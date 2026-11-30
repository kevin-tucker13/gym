import { useMemo, useState } from 'react';
import type { EntryLog, SessionItem, SessionLog, SetLog, Side } from '../types';
import { useStore } from '../state/store';
import { useTimer } from '../state/timer';
import { useToast } from '../state/toast';
import { itemOf, itemStatus } from '../state/selectors';
import { Icon } from './Icon';
import { Badge, Chips, Notice, Sheet, Stepper, Switch } from './ui';
import { ApprovalSheet, ItemBadges, prescriptionLine } from './domain';
import { LineChart } from './Charts';
import { fmtRest } from '../lib/prescription';
import { lastEntry, progressionEligibility, sidesOf, suggestionForItem } from '../lib/progression';
import { exerciseHistory, personalBests, setPB } from '../lib/stats';
import { describeSets, entryProgress, sideName } from '../lib/entry';
import { fmtDayMonth, fmtShort } from '../lib/dates';
import { fmtKg, fmtRestSecs, fmtSeconds, uid } from '../lib/util';

const RIR = [0, 1, 2, 3, 4].map((v) => ({ value: v, label: v === 4 ? '4+' : String(v), aria: v === 4 ? '4 or more reps in reserve' : `${v} reps in reserve` }));

export interface SupersetLink {
  position: 1 | 2;
  partner: EntryLog;
  /** Rest after each pair of sets. */
  pairRest: number | null;
  goToPartner: () => void;
}

interface Props {
  log: SessionLog;
  entry: EntryLog;
  open: boolean;
  onToggle: () => void;
  onCompleted: () => void;
  superset?: SupersetLink;
  holdLoads?: boolean;
}

export function ExerciseCard({ log, entry, open, onToggle, onCompleted, superset, holdLoads }: Props) {
  const { state, update } = useStore();
  const timer = useTimer();
  const toast = useToast();
  const [editing, setEditing] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [approvalId, setApprovalId] = useState<string | null>(null);
  const [dismissedSuggestion, setDismissedSuggestion] = useState(false);

  const ex = state.exercises[entry.exerciseId];
  const templateItem = itemOf(state, log.templateId, entry.itemId);
  const item: SessionItem = templateItem ?? {
    id: entry.itemId,
    exerciseId: entry.exerciseId,
    role: entry.role,
    section: entry.section,
    prescription: entry.prescription,
  };
  const st = itemStatus(state, ex, item);
  const p = entry.prescription;
  const prog = entryProgress(entry);
  const seconds = entry.tracking === 'seconds';
  const step = ex?.increment && ex.increment > 0 ? ex.increment : entry.domain === 'gym' ? 2.5 : 1;
  const eligibility = ex ? progressionEligibility(ex, item, state.approvals) : { eligible: false, reason: '' };
  const oneSide = (entry.sideList?.length ?? 0) === 1;

  const previous = useMemo(
    () => lastEntry(state.logs, entry.exerciseId, { itemId: entry.itemId, repMax: p.repMax, excludeLogId: log.id }),
    [state.logs, entry.exerciseId, entry.itemId, p.repMax, log.id],
  );
  const pbs = useMemo(() => personalBests(state.logs, entry.exerciseId, log.id, oneSide ? entry.sideList![0] : undefined), [state.logs, entry.exerciseId, log.id, oneSide, entry.sideList]);
  const suggestion = useMemo(
    () => (ex && templateItem ? suggestionForItem(state.logs, ex, templateItem, state.approvals, { excludeLogId: log.id, week: log.week, holdLoads }) : null),
    [state.logs, state.approvals, ex, templateItem, log.id, log.week, holdLoads],
  );

  const mutateEntry = (fn: (e: EntryLog) => void) =>
    update((d) => {
      const l = d.logs.find((x) => x.id === log.id);
      const e = l?.entries.find((x) => x.id === entry.id);
      if (e) fn(e);
    });
  const mutateSet = (setId: string, patch: Partial<SetLog>) =>
    mutateEntry((e) => {
      const s = e.sets.find((x) => x.id === setId);
      if (s) Object.assign(s, patch);
    });

  const restSeconds = p.restMin === undefined ? null : state.settings.restDefault === 'max' ? (p.restMax ?? p.restMin) : p.restMin;
  const letter = entry.superset?.charAt(0);
  const partnerTag = superset?.partner.superset;

  const complete = (s: SetLog) => {
    const doneSet = { ...s, done: true };
    const pb = entry.domain === 'gym' ? setPB(state.logs, entry.exerciseId, doneSet, log.id) : null;
    const thisRemaining = entry.sets.filter((x) => !x.done && x.id !== s.id).length;
    mutateSet(s.id, { done: true, doneAt: new Date().toISOString() });
    setEditing(null);
    if (pb === 'weight') toast(`New heaviest ${entry.name.toLowerCase()}${s.side ? ` (${s.side === 'L' ? 'left' : 'right'})` : ''}: ${fmtKg(s.weight)}`);
    else if (pb === 'reps') toast(`Rep best at ${fmtKg(s.weight)}: ${s.reps} reps`);

    if (superset) {
      const partnerLeft = !superset.partner.skipped && superset.partner.sets.some((x) => !x.done);
      if (superset.position === 1 && partnerLeft) {
        superset.goToPartner();
        return;
      }
      if (superset.pairRest) timer.start(superset.pairRest, `Superset ${letter}`);
      if (partnerLeft) superset.goToPartner();
      else if (thisRemaining === 0) onCompleted();
      return;
    }
    if (restSeconds) timer.start(restSeconds, seconds ? 'Walking recovery' : entry.name);
    if (thisRemaining === 0) onCompleted();
  };

  const addSet = () =>
    mutateEntry((e) => {
      for (const side of sidesOf(e)) {
        const last = [...e.sets].reverse().find((x) => x.side === side);
        e.sets.push({ id: uid('s'), ...(side ? { side } : {}), weight: last?.weight ?? null, reps: last?.reps ?? p.repMin, rir: null, done: false, extra: true });
      }
    });

  const removeSet = (id: string) => mutateEntry((e) => (e.sets = e.sets.filter((x) => x.id !== id)));

  const applySuggestion = (w: number) =>
    mutateEntry((e) => {
      for (const s of e.sets) if (!s.done) s.weight = w;
    });

  const locked = st.locked;
  const setLabel = (s: SetLog) => {
    const idx = entry.sets.filter((x) => x.side === s.side).indexOf(s) + 1;
    const noun = seconds ? 'Interval' : 'Set';
    return `${noun} ${idx}${s.side && !oneSide ? `, ${sideName(s.side, p.perSide ?? 'leg')}` : ''}${s.extra ? ' (extra)' : ''}`;
  };
  const firstOpenSet = entry.sets.find((s) => !s.done)?.id;
  const rirTargets = p.rirMin === undefined ? [] : RIR.map((r) => r.value).filter((v) => v >= p.rirMin! && v <= (p.rirMax ?? p.rirMin!));

  const restText = superset
    ? superset.position === 1
      ? `then straight to ${partnerTag}`
      : superset.pairRest
        ? `rest ${fmtRestSecs(superset.pairRest)} after each pair`
        : ''
    : seconds
      ? ''
      : p.restMin !== undefined
        ? fmtRest(p).toLowerCase()
        : '';

  const summary = (s: SetLog) => {
    if (seconds) return `${fmtSeconds(s.reps)} running`;
    const base = entry.tracking === 'weight-reps' ? `${fmtKg(s.weight)} × ${s.reps ?? '–'}` : `${s.reps ?? '–'} reps`;
    return `${base}${s.rir !== null ? `, RIR ${s.rir === 4 ? '4+' : s.rir}` : ''}`;
  };

  return (
    <article className={`ex${open ? ' open' : ''}${prog.complete && !locked ? ' complete' : ''}`} aria-label={entry.name} data-entry={entry.id}>
      <button className="ex-head" onClick={onToggle} aria-expanded={open}>
        <span className={`ex-tick${prog.complete && !locked ? ' done' : ''}`} aria-hidden="true">
          {locked ? <Icon name="lock" /> : prog.complete ? <Icon name="check" /> : `${prog.done}/${prog.required}`}
        </span>
        <span className="grow">
          <span className="ex-name" style={{ display: 'block' }}>
            {entry.superset && <span className="ss-tag">{entry.superset}</span>}
            {entry.name}
          </span>
          <span className="ex-rx" style={{ display: 'block' }}>
            {entry.skipped ? 'Skipped' : prescriptionLine(p, entry.tracking)}
            {!entry.skipped && restText ? `, ${restText}` : ''}
            {entry.optional ? ' · optional' : ''}
          </span>
        </span>
        <Icon name="chevronDown" width={18} height={18} style={{ transform: open ? 'rotate(180deg)' : undefined, color: 'var(--text-3)', flex: 'none' }} />
      </button>

      {open && (
        <div className="ex-body">
          <ItemBadges state={state} ex={ex} item={item} compact />

          {entry.phaseNote && (
            <p className="small" style={{ marginTop: 8 }}>
              {entry.phaseNote}
            </p>
          )}
          {p.note && (
            <p className="small muted" style={{ marginTop: 8 }}>
              {p.note}.
            </p>
          )}

          {ex && ex.cues.length > 0 && (
            <details className="cues">
              <summary>How to do it</summary>
              <ul className="plain small">
                {ex.cues.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </details>
          )}

          {locked ? (
            <div className="locked">
              <p style={{ fontWeight: 650 }}>Approval required before logging</p>
              <p className="small muted" style={{ marginTop: 4 }}>
                This is a proposed addition. Discuss it with your physiotherapist first; once they agree, record their approval to unlock it.
              </p>
              <button className="btn small" style={{ marginTop: 10 }} onClick={() => setApprovalId(item.approvalId ?? null)}>
                <Icon name="shieldCheck" /> Record physio approval
              </button>
            </div>
          ) : (
            <>
              <div className="ex-meta">
                <div className="cell">
                  <div className="k">Last time{previous ? `, ${fmtDayMonth(previous.log.date)}` : ''}</div>
                  <div className="v">{previous ? describeSets(previous.entry.sets, entry.tracking) : ex?.startWeightKg ? `Start at ${fmtKg(ex.startWeightKg)}` : 'No log yet'}</div>
                </div>
                <div className="cell">
                  <div className="k">{seconds ? 'Longest interval' : `Personal best${oneSide ? ' (left)' : ''}`}</div>
                  <div className="v">
                    {seconds
                      ? pbs.mostReps
                        ? fmtSeconds(pbs.mostReps.reps)
                        : '–'
                      : entry.tracking === 'weight-reps' && pbs.heaviest
                        ? `${fmtKg(pbs.heaviest.weight)} × ${pbs.heaviest.reps}`
                        : pbs.mostReps
                          ? `${pbs.mostReps.reps} reps`
                          : '–'}
                  </div>
                </div>
              </div>

              {entry.domain === 'gym' && !eligibility.eligible && (
                <Notice tone="warn" icon="shield">
                  {eligibility.reason}
                </Notice>
              )}
              {entry.domain === 'gym' && eligibility.eligible && holdLoads && <p className="small faint" style={{ marginBottom: 10 }}>Review week: keep loads steady.</p>}
              {entry.domain !== 'gym' && (
                <p className="small faint" style={{ marginBottom: 10 }}>
                  {seconds ? 'Interval length changes only when your physiotherapist permits the next stage.' : 'Clinician-controlled: load and difficulty stay as prescribed.'}
                </p>
              )}

              {suggestion && suggestion.status === 'increase' && !dismissedSuggestion && suggestion.suggested !== undefined && entry.sets.some((s) => !s.done) && (
                <div className="suggest">
                  <p>
                    <strong>Optional progression.</strong> {suggestion.message}
                  </p>
                  <p className="faint xsmall" style={{ marginTop: 4 }}>
                    Based on {fmtShort(suggestion.basedOnDate ?? '')}. Only if it feels right today.
                  </p>
                  <div className="row" style={{ marginTop: 10 }}>
                    <button className="btn small primary" onClick={() => applySuggestion(suggestion.suggested!)}>
                      Use {fmtKg(suggestion.suggested)}
                    </button>
                    <button className="btn small ghost" onClick={() => setDismissedSuggestion(true)}>
                      Keep {fmtKg(suggestion.weight)}
                    </button>
                  </div>
                </div>
              )}

              {entry.skipped ? (
                <div className="row between">
                  <span className="muted small">Skipped today</span>
                  <button className="btn small" onClick={() => mutateEntry((e) => (e.skipped = false))}>
                    Undo skip
                  </button>
                </div>
              ) : (
                <div>
                  {entry.sets.map((s) =>
                    s.done && editing !== s.id ? (
                      <button key={s.id} className="setline" onClick={() => setEditing(s.id)} aria-label={`${setLabel(s)} done. Edit`}>
                        <span className="check" aria-hidden="true">
                          <Icon name="check" />
                        </span>
                        <span className="grow">
                          <span className="small muted">{setLabel(s)}</span>
                          <span className="what" style={{ display: 'block' }}>
                            {summary(s)}
                          </span>
                        </span>
                        <Icon name="edit" width={16} height={16} style={{ color: 'var(--text-3)' }} />
                      </button>
                    ) : (
                      <div key={s.id} className="setcard" style={s.id === firstOpenSet || editing === s.id ? undefined : { opacity: 0.85 }}>
                        <div className="row between">
                          <span className="set-label">{setLabel(s)}</span>
                          {!s.done && (s.extra || entry.sets.filter((x) => x.side === s.side).indexOf(s) >= p.sets) && (
                            <button className="btn ghost small" onClick={() => removeSet(s.id)} aria-label={`Remove ${setLabel(s)}`}>
                              Remove
                            </button>
                          )}
                        </div>
                        <div className={`steppers${entry.tracking !== 'weight-reps' ? ' single' : ''}`}>
                          {entry.tracking === 'weight-reps' && <Stepper value={s.weight} onChange={(v) => mutateSet(s.id, { weight: v })} step={step} unit="kg" label={`${setLabel(s)} weight`} />}
                          {seconds ? (
                            <Stepper value={s.reps} onChange={(v) => mutateSet(s.id, { reps: v === null ? null : Math.round(v) })} step={15} max={3600} unit="seconds running" label={`${setLabel(s)} seconds`} decimals={0} />
                          ) : (
                            <Stepper value={s.reps} onChange={(v) => mutateSet(s.id, { reps: v === null ? null : Math.round(v) })} step={1} max={500} unit="reps" label={`${setLabel(s)} reps`} decimals={0} />
                          )}
                        </div>
                        {entry.domain === 'gym' && entry.tracking === 'weight-reps' && (
                          <div className="rir-row">
                            <span className="rir-label" title="Reps in reserve">
                              RIR
                            </span>
                            <Chips label={`${setLabel(s)} reps in reserve`} compact options={RIR} value={s.rir} onChange={(v) => mutateSet(s.id, { rir: v })} highlight={rirTargets} />
                          </div>
                        )}
                        {s.done ? (
                          <>
                            <button className="btn block done-btn" onClick={() => setEditing(null)}>
                              Save changes
                            </button>
                            <button
                              className="btn ghost small"
                              style={{ marginTop: 8 }}
                              onClick={() => {
                                mutateSet(s.id, { done: false });
                                setEditing(null);
                              }}
                            >
                              Mark as not done
                            </button>
                          </>
                        ) : (
                          <button className="btn primary block done-btn" onClick={() => complete(s)} aria-label={`Complete ${setLabel(s)}`}>
                            <Icon name="check" /> {superset?.position === 1 && !superset.partner.skipped && superset.partner.sets.some((x) => !x.done) ? `Done, go to ${partnerTag}` : 'Done'}
                          </button>
                        )}
                      </div>
                    ),
                  )}

                  {rirTargets.length > 0 && entry.sets.some((s) => !s.done) && (
                    <p className="xsmall faint" style={{ marginTop: 8 }}>
                      Outlined RIR = today’s target.
                    </p>
                  )}

                  <div className="row wrap" style={{ marginTop: 10 }}>
                    <button className="btn small" onClick={addSet}>
                      <Icon name="plus" /> Add {seconds ? 'interval' : 'set'}
                    </button>
                    {(superset?.pairRest ?? restSeconds) ? (
                      <button className="btn small" onClick={() => timer.start((superset?.pairRest ?? restSeconds)!, seconds ? 'Walking recovery' : superset ? `Superset ${letter}` : entry.name)}>
                        <Icon name="clock" /> {seconds ? 'Walk' : 'Rest'} {fmtRestSecs(superset?.pairRest ?? restSeconds)}
                      </button>
                    ) : (
                      !superset && (
                        <button className="btn small" onClick={() => timer.start(60, entry.name)}>
                          <Icon name="clock" /> 60 s break
                        </button>
                      )
                    )}
                    <button className="btn small ghost" onClick={() => setHistoryOpen(true)}>
                      <Icon name="history" /> History
                    </button>
                    {!prog.complete && (
                      <button className="btn small ghost" onClick={() => mutateEntry((e) => (e.skipped = true))}>
                        Skip
                      </button>
                    )}
                  </div>
                </div>
              )}

              {entry.domain === 'gym' && entry.tracking === 'weight-reps' && !entry.skipped && (
                <div style={{ marginTop: 12 }}>
                  <Switch checked={entry.techniqueOk} onChange={(v) => mutateEntry((e) => (e.techniqueOk = v))} label="Technique felt controlled" hint="Progression suggestions only use sessions where this is on" />
                </div>
              )}

              <label className="field" style={{ marginTop: 12 }}>
                <span>Notes for today</span>
                <textarea className="input" value={entry.note} placeholder={seconds ? 'How the run felt, any knee symptoms' : 'How it felt, set-up changes, symptoms'} onChange={(e) => mutateEntry((x) => (x.note = e.target.value))} />
              </label>
              {!seconds && (
                <label className="field">
                  <span>Set-up notes (kept for next time)</span>
                  <input
                    className="input"
                    value={ex?.setupNotes ?? ''}
                    placeholder="Seat height, pin position, grip"
                    onChange={(e) =>
                      update((d) => {
                        const x = d.exercises[entry.exerciseId];
                        if (x) x.setupNotes = e.target.value;
                      })
                    }
                  />
                </label>
              )}
            </>
          )}
        </div>
      )}

      <ApprovalSheet approvalId={approvalId} onClose={() => setApprovalId(null)} />
      <HistorySheet open={historyOpen} onClose={() => setHistoryOpen(false)} exerciseId={entry.exerciseId} name={entry.name} excludeLogId={log.id} />
    </article>
  );
}

export function HistorySheet({ open, onClose, exerciseId, name, excludeLogId }: { open: boolean; onClose: () => void; exerciseId: string; name: string; excludeLogId?: string }) {
  const { state } = useStore();
  const history = useMemo(() => exerciseHistory(state.logs.filter((l) => l.id !== excludeLogId), exerciseId), [state.logs, exerciseId, excludeLogId]);
  const pbs = useMemo(() => personalBests(state.logs, exerciseId, excludeLogId), [state.logs, exerciseId, excludeLogId]);
  if (!open) return null;
  const tracking = history[0]?.entry.tracking ?? state.exercises[exerciseId]?.tracking;
  const lr = history.some((h) => h.entry.sides === 'lr');
  const weighted = history.some((h) => h.topWeight !== null && h.topWeight > 0);
  const unit = tracking === 'seconds' ? 's' : weighted ? 'kg' : 'reps';
  const series = lr
    ? (['L', 'R'] as Side[])
        .map((side, i) => ({
          name: side === 'L' ? 'Left' : 'Right',
          color: i === 0 ? 'var(--series-1)' : 'var(--series-2)',
          points: history.filter((h) => h.sideTop[side]).map((h) => ({ x: h.date, y: (weighted ? h.sideTop[side]!.weight : h.sideTop[side]!.reps) ?? 0 })),
        }))
        .filter((s) => s.points.length)
    : [{ name: weighted ? 'Top set' : tracking === 'seconds' ? 'Interval' : 'Reps', color: 'var(--series-1)', points: history.map((h) => ({ x: h.date, y: (weighted ? h.topWeight : h.topReps) ?? 0 })) }];
  return (
    <Sheet open={open} onClose={onClose} title={name}>
      <div className="stack">
        {pbs.heaviest && (
          <div className="badges">
            <Badge tone="neutral" icon="award">
              Heaviest {fmtKg(pbs.heaviest.weight)} × {pbs.heaviest.reps}
            </Badge>
            {pbs.bestSessionVolume && <Badge tone="neutral">Best session volume {Math.round(pbs.bestSessionVolume.volume)} kg</Badge>}
          </div>
        )}
        <LineChart series={series} label={`${name} ${weighted ? 'top weight' : tracking === 'seconds' ? 'interval length' : 'reps'} per session`} unit={unit} height={160} emptyText="No previous sessions yet." />
        {history.length > 0 && (
          <table className="data">
            <thead>
              <tr>
                <th>Date</th>
                <th>Sets</th>
              </tr>
            </thead>
            <tbody>
              {[...history]
                .reverse()
                .slice(0, 12)
                .map((h) => (
                  <tr key={h.logId + h.entry.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{fmtDayMonth(h.date)}</td>
                    <td>
                      {describeSets(h.entry.sets, h.entry.tracking)}
                      {h.entry.note && <div className="faint xsmall">{h.entry.note}</div>}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
      </div>
    </Sheet>
  );
}
