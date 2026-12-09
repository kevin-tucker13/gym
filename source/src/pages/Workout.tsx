import { useEffect, useMemo, useState } from 'react';
import type { EntryLog, ItemSection, PlannedSession, SessionLog } from '../types';
import { useStore } from '../state/store';
import { activeLog, phaseForDate, templateOf, usePlan, useToday } from '../state/selectors';
import { navigate, useLocation } from '../state/router';
import { useToast } from '../state/toast';
import { useConfirm } from '../state/confirm';
import { Icon } from '../components/Icon';
import { Badge, Chips, Empty, Notice, PageHead, Progress, Sheet, Stepper, Switch } from '../components/ui';
import { ExerciseCard, type SupersetLink } from '../components/ExerciseCard';
import { prescriptionLine } from '../components/domain';
import { deleteSession, finishSession, itemPrescription, startSession } from '../lib/session';
import { phaseOf, trainingOn } from '../lib/schedule';
import { entryProgress, sessionProgress } from '../lib/entry';
import { evaluateDoubleProgression } from '../lib/progression';
import { personalBests, sessionSetCount, sessionVolume } from '../lib/stats';
import { fmtLong, fmtShort, minutesBetween } from '../lib/dates';
import { fmtKg, fmtNum, fmtRestSecs, fmtSeconds } from '../lib/util';
import { SAFETY } from '../data/content';

export function WorkoutPage() {
  const { state } = useStore();
  const { params } = useLocation();
  const log = activeLog(state);
  const doneId = params.get('done');
  if (log) return <Logger log={log} />;
  const done = doneId ? state.logs.find((l) => l.id === doneId && l.status === 'completed') : undefined;
  return <StartView summary={done} />;
}

/* ------------------------------------------------------------------ */
/* Before a session                                                     */
/* ------------------------------------------------------------------ */

export function useStartSession() {
  const { state, update } = useStore();
  const today = useToday();
  const toast = useToast();
  const plan = usePlan();
  const confirm = useConfirm();
  return async (templateId: string, plannedArg?: PlannedSession) => {
    // Starting a session that is planned for today counts towards that plan entry.
    const planned = plannedArg ?? plan.find((p) => p.templateId === templateId && p.date === today && p.status === 'planned' && !p.logId);
    if (state.activeLogId) {
      toast('Finish or discard the session in progress first.');
      navigate('workout');
      return;
    }
    if (
      planned &&
      planned.date !== today &&
      !(await confirm({ title: `Start ${planned.template.name} today?`, body: `It is planned for ${fmtShort(planned.date)}. Starting now moves it to today.`, confirmLabel: 'Move and start' }))
    )
      return;
    update((d) => {
      startSession(d, templateId, today, planned);
    });
    navigate('workout');
  };
}

function SessionPreview({ p }: { p: PlannedSession }) {
  const { state } = useStore();
  const { week } = phaseForDate(state, p.date);
  return (
    <ol className="plain small" style={{ marginTop: 10, listStyle: 'none', paddingLeft: 0 }}>
      {p.template.items.map((i) => {
        const ex = state.exercises[i.exerciseId];
        const rx = itemPrescription(state, i, week);
        return (
          <li key={i.id} className="row" style={{ alignItems: 'baseline', gap: 6 }}>
            {i.superset && <span className="ss-tag">{i.superset}</span>}
            <span className="grow">
              <span style={{ color: 'var(--text)' }}>{i.label ?? ex?.name}</span> {prescriptionLine(rx, ex?.tracking)}
              {i.optional ? ' (optional)' : ''}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function StartView({ summary }: { summary?: SessionLog }) {
  const { state, update } = useStore();
  const confirm = useConfirm();
  const today = useToday();
  const plan = usePlan();
  const start = useStartSession();
  const todays = trainingOn(plan, today);
  const recent = useMemo(
    () =>
      state.logs
        .filter((l) => l.status === 'completed')
        .sort((a, b) => (a.date + a.startedAt < b.date + b.startedAt ? 1 : -1))
        .slice(0, 6),
    [state.logs],
  );

  return (
    <>
      <PageHead title="Today's workout" sub={fmtLong(today)} />
      {summary && <SessionSummary log={summary} />}

      {todays.length === 0 ? (
        <div className="card">
          <h2>Recovery day</h2>
          <p className="muted" style={{ marginTop: 6 }}>
            Rest, comfortable walking and normal daily activity. To catch up on a missed session, start it below and it will be logged as an extra session.
          </p>
        </div>
      ) : (
        <div className="stack">
          {todays.map((p) => (
            <div className="card" key={p.key}>
              <div className="row between" style={{ alignItems: 'flex-start' }}>
                <div>
                  <h2>{p.template.name}</h2>
                  <p className="muted small">{p.template.description ?? p.template.focus}</p>
                </div>
                {p.status === 'completed' ? (
                  <Badge tone="good" icon="check">
                    Done
                  </Badge>
                ) : p.status === 'skipped' ? (
                  <Badge tone="neutral">Skipped</Badge>
                ) : null}
              </div>
              {p.note && (
                <p className="small muted" style={{ marginTop: 8 }}>
                  {p.note}
                </p>
              )}
              {p.template.kind === 'gym' && (
                <p className="small" style={{ marginTop: 10 }}>
                  Warm up for 7–10 minutes first. Sessions take about 65–75 minutes in all.
                </p>
              )}
              {p.template.note && (
                <p className="small" style={{ marginTop: 10 }}>
                  {p.template.note}
                </p>
              )}
              <SessionPreview p={p} />
              {p.status !== 'completed' && (
                <button className="btn primary large block" style={{ marginTop: 14 }} onClick={() => start(p.templateId, p)}>
                  <Icon name="play" /> Start {p.template.name}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <h2 className="section-title">Start a different session</h2>
      <div className="card">
        <p className="small muted" style={{ marginBottom: 10 }}>
          For catch-up or extra sessions.
        </p>
        <div className="grid-2">
          {state.templates
            .filter((t) => t.kind !== 'rest')
            .map((t) => (
              <button key={t.id} className="btn" onClick={() => start(t.id)}>
                {t.name}
                {t.kind === 'physio' ? ` (${['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][t.weekday]})` : ''}
              </button>
            ))}
        </div>
      </div>

      <h2 className="section-title">Recent sessions</h2>
      {recent.length === 0 ? (
        <div className="card">
          <Empty>
            <p>Your completed sessions will appear here.</p>
          </Empty>
        </div>
      ) : (
        <div className="card">
          <ul className="list">
            {recent.map((l) => (
              <li key={l.id} className="row between">
                <a href={`#/workout?done=${l.id}`} style={{ textDecoration: 'none', color: 'inherit' }} className="grow">
                  <div style={{ fontWeight: 600 }}>
                    {l.templateName} {l.demo && <Badge tone="neutral">Sample</Badge>}
                  </div>
                  <div className="small muted">
                    {fmtShort(l.date)}, {l.durationMin ?? '–'} min{l.kind === 'gym' ? `, ${fmtNum(sessionVolume(l))} kg volume` : ''}
                  </div>
                </a>
                <button
                  className="btn small ghost"
                  onClick={async () => {
                    if (await confirm({ title: `Delete ${l.templateName}, ${fmtShort(l.date)}?`, body: 'This removes its sets from your history.', confirmLabel: 'Delete session', danger: true }))
                      update((d) => deleteSession(d, l.id));
                  }}
                  aria-label={`Delete ${l.templateName} on ${fmtShort(l.date)}`}
                >
                  <Icon name="trash" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

function SessionSummary({ log }: { log: SessionLog }) {
  const { state } = useStore();
  const volume = sessionVolume(log);
  const sets = sessionSetCount(log);
  const nextTime = log.entries
    .filter((e) => e.progressionEligible && e.domain === 'gym' && !e.skipped)
    .map((e) => ({ e, r: evaluateDoubleProgression(e, state.exercises[e.exerciseId]?.increment ?? 2.5) }))
    .filter((x) => x.r.status === 'increase');
  const pbs = log.entries
    .filter((e) => e.domain === 'gym' && e.tracking === 'weight-reps')
    .map((e) => {
      const before = personalBests(state.logs, e.exerciseId, log.id).heaviest?.weight ?? 0;
      const top = Math.max(0, ...e.sets.filter((s) => s.done).map((s) => s.weight ?? 0));
      return before > 0 && top > before ? { name: e.name, top } : null;
    })
    .filter((x): x is { name: string; top: number } => !!x);
  const run = log.entries.find((e) => e.tracking === 'seconds');
  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <div className="card-title">
        <h2>
          {log.templateName}, {fmtShort(log.date)}
        </h2>
        <Badge tone="good" icon="check">
          Saved
        </Badge>
      </div>
      <div className="grid-3">
        <div className="stat">
          <div className="label">Duration</div>
          <div className="value">{log.durationMin ?? '–'}</div>
          <div className="hint">minutes</div>
        </div>
        <div className="stat">
          <div className="label">Sets</div>
          <div className="value">{sets}</div>
          <div className="hint">completed</div>
        </div>
        <div className="stat">
          <div className="label">{log.kind === 'gym' ? 'Volume' : 'Difficulty'}</div>
          <div className="value">{log.kind === 'gym' ? fmtNum(volume) : (log.difficulty ?? '–')}</div>
          <div className="hint">{log.kind === 'gym' ? 'kg × reps' : 'out of 10'}</div>
        </div>
      </div>
      {run && (
        <p className="small" style={{ marginTop: 12 }}>
          Running: {run.sets.filter((s) => s.done).length} × {fmtSeconds(run.prescription.repMax)} intervals completed.
        </p>
      )}
      {pbs.length > 0 && (
        <p className="small" style={{ marginTop: 12 }}>
          New heaviest: {pbs.map((p) => `${p.name} ${fmtKg(p.top)}`).join('; ')}.
        </p>
      )}
      {nextTime.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <p className="small" style={{ fontWeight: 650 }}>
            Ready to progress next time (optional)
          </p>
          <ul className="plain small">
            {nextTime.map(({ e, r }) => (
              <li key={e.id}>
                {e.name}: {fmtKg(r.weight)} → {fmtKg(r.suggested)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {log.kind === 'physio' && (
        <p className="small faint" style={{ marginTop: 12 }}>
          Physiotherapy loads and running intervals stay as prescribed. No progression is suggested.
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* During a session                                                     */
/* ------------------------------------------------------------------ */

const SECTION_LABEL: Record<ItemSection, { title: string; hint: string }> = {
  activation: { title: 'Activation', hint: 'Physio-prescribed, before you start' },
  main: { title: 'Exercises', hint: 'Supersets alternate set by set' },
  running: { title: 'Running', hint: 'Physio-controlled' },
  knee: { title: 'Physiotherapy exercises', hint: 'Physio-prescribed' },
  proposed: { title: 'Proposed additions', hint: 'Need physiotherapist approval' },
  shoulder: { title: 'Shoulder exercises', hint: 'Physio-prescribed' },
};

const SECTION_ORDER: ItemSection[] = ['activation', 'running', 'main', 'knee', 'proposed', 'shoulder'];

type Block = { kind: 'single'; entry: EntryLog } | { kind: 'superset'; letter: string; entries: [EntryLog, EntryLog] };

function blocksOf(entries: EntryLog[]): Block[] {
  const out: Block[] = [];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const n = entries[i + 1];
    if (e.superset && n?.superset && e.superset.charAt(0) === n.superset.charAt(0)) {
      out.push({ kind: 'superset', letter: e.superset.charAt(0), entries: [e, n] });
      i++;
    } else out.push({ kind: 'single', entry: e });
  }
  return out;
}

function Elapsed({ since }: { since: string }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => tick((x) => x + 1), 15_000);
    return () => window.clearInterval(id);
  }, []);
  return <>{minutesBetween(since, new Date().toISOString())} min</>;
}

function Logger({ log }: { log: SessionLog }) {
  const { state, update } = useStore();
  const flat = useMemo(() => SECTION_ORDER.flatMap((s) => log.entries.filter((e) => e.section === s)), [log.entries]);
  const firstOpen = flat.find((e) => !entryProgress(e).complete && !(e.role === 'proposed' && !e.approvalGranted));
  const [openId, setOpenId] = useState<string | null>(() => firstOpen?.id ?? flat[0]?.id ?? null);
  const [finishing, setFinishing] = useState(false);
  const prog = sessionProgress(log);
  const template = templateOf(state, log.templateId);
  const phase = log.week ? phaseOf(state, log.week) : undefined;

  const sections = useMemo(
    () =>
      SECTION_ORDER.map((s) => ({ section: s, blocks: blocksOf(log.entries.filter((e) => e.section === s)) })).filter((g) => g.blocks.length > 0),
    [log.entries],
  );

  const focus = (id: string | null) => {
    setOpenId(id);
    if (id) window.setTimeout(() => document.querySelector(`[data-entry="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  };

  const advance = (from: EntryLog) => {
    const idx = flat.findIndex((e) => e.id === from.id);
    const next = [...flat.slice(idx + 1), ...flat.slice(0, idx)].find((e) => e.id !== from.id && !entryProgress(e).complete && !(e.role === 'proposed' && !e.approvalGranted));
    focus(next?.id ?? null);
  };

  const card = (e: EntryLog, superset?: SupersetLink) => (
    <ExerciseCard key={e.id} log={log} entry={e} open={openId === e.id} onToggle={() => setOpenId(openId === e.id ? null : e.id)} onCompleted={() => advance(e)} superset={superset} holdLoads={phase?.holdLoads} />
  );

  return (
    <>
      <div className="wo-head">
        <div className="row between">
          <div className="grow">
            <div className="title">{log.templateName}</div>
            <div className="small muted">
              <Elapsed since={log.startedAt} />, {prog.complete} of {prog.total} exercises done
            </div>
          </div>
          <button className="btn primary" onClick={() => setFinishing(true)}>
            <Icon name="flag" /> Finish
          </button>
        </div>
        <div style={{ marginTop: 10 }}>
          <Progress value={prog.ratio} label="Session progress" />
        </div>
      </div>

      <div className="stack">
        {log.kind === 'gym' && (
          <Notice tone="info" icon="clock">
            Warm up for 7–10 minutes before your first working set. If time runs short, drop the sets marked trim first, then arm isolation. Keep the leg work.
          </Notice>
        )}
        {phase?.note && log.kind === 'gym' && (
          <Notice tone="info" icon="calendar" title={phase.label === 'Review' ? 'Review week.' : `${phase.label}: ${phase.focus}.`}>
            {phase.label === 'Review' ? phase.note.replace(/^Review week, 4–6 January\. /, '') : phase.note}
          </Notice>
        )}
        {log.kind === 'physio' && (
          <Notice tone="info" icon="clipboard">
            {template?.note ? `${template.note} ` : ''}
            {SAFETY.physioReminder}
          </Notice>
        )}
      </div>

      {sections.map((g) => (
        <section key={g.section} aria-labelledby={`sec-${g.section}`}>
          <div className="group-label">
            <h2 id={`sec-${g.section}`}>{SECTION_LABEL[g.section].title}</h2>
            <span className="faint">{SECTION_LABEL[g.section].hint}</span>
          </div>
          {g.blocks.map((b) => {
            if (b.kind === 'single') return card(b.entry);
            const [a, c] = b.entries;
            const pairRest = c.prescription.restMin ?? a.prescription.restMin ?? null;
            return (
              <div className="superset" key={a.id} role="group" aria-label={`Superset ${b.letter}`}>
                <div className="superset-head">
                  <strong>Superset {b.letter}</strong>
                  <span className="faint">Alternate {a.superset} and {c.superset}{pairRest ? `, rest ${fmtRestSecs(pairRest)} after each pair` : ''}</span>
                </div>
                {card(a, { position: 1, partner: c, pairRest, goToPartner: () => focus(c.id) })}
                {card(c, { position: 2, partner: a, pairRest, goToPartner: () => focus(a.id) })}
              </div>
            );
          })}
        </section>
      ))}

      <SymptomsCard log={log} />

      <label className="field" style={{ marginTop: 16 }}>
        <span>Session notes</span>
        <textarea
          className="input"
          value={log.note}
          onChange={(e) =>
            update((d) => {
              const l = d.logs.find((x) => x.id === log.id);
              if (l) l.note = e.target.value;
            })
          }
        />
      </label>

      <button className="btn primary large block" style={{ marginTop: 20 }} onClick={() => setFinishing(true)}>
        <Icon name="flag" /> Finish session
      </button>

      <FinishSheet log={log} open={finishing} onClose={() => setFinishing(false)} />
    </>
  );
}

function SymptomsCard({ log }: { log: SessionLog }) {
  const { update } = useStore();
  const s = log.symptoms;
  const set = (patch: Partial<SessionLog['symptoms']>) =>
    update((d) => {
      const l = d.logs.find((x) => x.id === log.id);
      if (l) l.symptoms = { ...l.symptoms, ...patch };
    });
  return (
    <section className="card" style={{ marginTop: 22 }} aria-labelledby="symptoms-title">
      <h2 id="symptoms-title" style={{ marginBottom: 4 }}>
        Symptoms
      </h2>
      <p className="small muted" style={{ marginBottom: 12 }}>
        A record for you and your physiotherapist. The app doesn’t interpret it.
      </p>
      <div className="stack-lg">
        <div>
          <span className="field-label">Knee pain during the session (0–10)</span>
          <Chips label="Knee pain" compact options={Array.from({ length: 11 }, (_, i) => ({ value: i, label: String(i) }))} value={s.kneePain ?? null} onChange={(v) => set({ kneePain: v })} />
        </div>
        <Switch checked={!!s.givingWay} onChange={(v) => set({ givingWay: v })} label="Knee gave way, locked or felt unstable" />
        {s.givingWay && (
          <Notice tone="alert" title="Clinical review:">
            {SAFETY.clinicalReview}
          </Notice>
        )}
        <label className="field">
          <span>Knee notes</span>
          <input className="input" value={s.knee ?? ''} onChange={(e) => set({ knee: e.target.value })} placeholder="Pain, swelling, confidence" />
        </label>
        {log.kind === 'gym' && <p className="small faint">{SAFETY.kneeLoad}</p>}
        <label className="field">
          <span>Shoulder notes</span>
          <input className="input" value={s.shoulder ?? ''} onChange={(e) => set({ shoulder: e.target.value })} placeholder="e.g. comfortable, ache at top of press" />
        </label>
        <Switch checked={!!s.shoulderNeuro} onChange={(v) => set({ shoulderNeuro: v })} label="New or worsening pins and needles, numbness or weakness" />
        {s.shoulderNeuro && (
          <Notice tone="alert" title="Stop and seek advice:">
            {SAFETY.neuro}
          </Notice>
        )}
      </div>
    </section>
  );
}

function FinishSheet({ log, open, onClose }: { log: SessionLog; open: boolean; onClose: () => void }) {
  const { update } = useStore();
  const confirm = useConfirm();
  const toast = useToast();
  const [minutes, setMinutes] = useState<number | null>(null);
  const [difficulty, setDifficulty] = useState<number | null>(null);
  useEffect(() => {
    if (open) {
      setMinutes(minutesBetween(log.startedAt, new Date().toISOString()));
      setDifficulty(log.difficulty ?? null);
    }
  }, [open, log.startedAt, log.difficulty]);
  const prog = sessionProgress(log);
  const unticked = log.entries.reduce((n, e) => n + (e.skipped || e.optional || (e.role === 'proposed' && !e.approvalGranted) ? 0 : e.sets.filter((s) => !s.done && !s.extra).length), 0);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Finish session"
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Keep going
          </button>
          <button
            className="btn primary"
            onClick={() => {
              update((d) => finishSession(d, log.id, { durationMin: minutes ?? undefined, difficulty }));
              toast(`${log.templateName} saved`);
              onClose();
              navigate('workout', { done: log.id });
            }}
          >
            Save session
          </button>
        </>
      }
    >
      <div className="stack-lg">
        <p className="muted small">
          {prog.complete} of {prog.total} exercises complete.
          {unticked > 0 ? ` ${unticked} set${unticked === 1 ? ' is' : 's are'} not ticked and won’t be saved.` : ''}
        </p>
        <div>
          <span className="field-label">Duration</span>
          <Stepper value={minutes} onChange={setMinutes} step={5} max={300} unit="minutes" label="Duration" decimals={0} />
        </div>
        <div>
          <span className="field-label">How hard was the session overall? (1 very easy – 10 maximal)</span>
          <Chips label="Session difficulty" compact options={Array.from({ length: 10 }, (_, i) => ({ value: i + 1, label: String(i + 1) }))} value={difficulty} onChange={setDifficulty} />
        </div>
        <button
          className="btn danger block"
          onClick={async () => {
            if (await confirm({ title: 'Discard this session?', body: 'Nothing from it will be saved.', confirmLabel: 'Discard', danger: true })) {
              update((d) => deleteSession(d, log.id));
              onClose();
              toast('Session discarded');
            }
          }}
        >
          Discard session
        </button>
      </div>
    </Sheet>
  );
}
