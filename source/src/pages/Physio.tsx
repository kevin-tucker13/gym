import { useMemo, useState } from 'react';
import type { SessionItem } from '../types';
import { useStore } from '../state/store';
import { activeApprovals, useToday } from '../state/selectors';
import { navigate, useLocation } from '../state/router';
import { useToast } from '../state/toast';
import { Icon } from '../components/Icon';
import { Badge, Notice, PageHead, Segmented, Sheet, TextField } from '../components/ui';
import { ApprovalSheet, ItemBadges, prescriptionText } from '../components/domain';
import { useStartSession } from './Workout';
import { fmtDateTime, fmtShort } from '../lib/dates';
import { fmtPrescription } from '../lib/prescription';
import { setRunningStage } from '../lib/session';
import { fmtSeconds } from '../lib/util';
import { SAFETY } from '../data/content';

type Tab = 'exercises' | 'running' | 'approvals';
const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function PhysioPage() {
  const { state } = useStore();
  const { params } = useLocation();
  const hasApprovals = activeApprovals(state).length > 0;
  const tabs: Tab[] = hasApprovals ? ['exercises', 'running', 'approvals'] : ['exercises', 'running'];
  const initial = params.get('tab') as Tab | null;
  const [tab, setTab] = useState<Tab>(initial && tabs.includes(initial) ? initial : 'exercises');
  return (
    <>
      <PageHead title="Physio" sub="Rehabilitation and running, kept separate from your gym programme" />
      <Segmented
        label="Physio sections"
        value={tab}
        onChange={(v) => {
          setTab(v);
          navigate('physio', { tab: v });
        }}
        options={[
          { value: 'exercises' as Tab, label: 'Exercises' },
          { value: 'running' as Tab, label: 'Running' },
          ...(hasApprovals ? [{ value: 'approvals' as Tab, label: 'Approvals' }] : []),
        ]}
      />
      {tab === 'exercises' && <ExercisesTab />}
      {tab === 'running' && <RunningTab />}
      {tab === 'approvals' && <ApprovalsTab />}
    </>
  );
}

function ExerciseRow({ item }: { item: SessionItem }) {
  const { state } = useStore();
  const ex = state.exercises[item.exerciseId];
  const [approvalId, setApprovalId] = useState<string | null>(null);
  if (!ex) return null;
  const gate = item.approvalId ?? ex.approvalId;
  const approved = gate ? state.approvals[gate]?.approved : true;
  return (
    <li>
      <details className="disclosure">
        <summary>
          <span style={{ display: 'block' }}>
            <span style={{ display: 'block', fontWeight: 650 }}>{item.label ?? ex.name}</span>
            <span className="small muted" style={{ display: 'block', marginTop: 2 }}>
              {prescriptionText(state, ex, item)}
              {item.prescription.note ? `. ${item.prescription.note}` : ''}
            </span>
            <span style={{ display: 'block', marginTop: 8 }}>
              <ItemBadges state={state} ex={ex} item={item} />
            </span>
          </span>
          <Icon name="chevronDown" className="chev" width={18} height={18} />
        </summary>
        <ul className="plain small" style={{ marginTop: 8 }}>
          {ex.cues.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        {gate && (
          <button className="btn small" style={{ marginTop: 10 }} onClick={() => setApprovalId(gate)}>
            <Icon name={approved ? 'shieldCheck' : 'shield'} /> {approved ? 'View approval' : 'Record physio approval'}
          </button>
        )}
      </details>
      <ApprovalSheet approvalId={approvalId} onClose={() => setApprovalId(null)} />
    </li>
  );
}

function ExercisesTab() {
  const { state } = useStore();
  const start = useStartSession();
  const physio = state.templates.filter((t) => t.kind === 'physio');
  const items = useMemo(() => {
    const seen = new Set<string>();
    const out: SessionItem[] = [];
    for (const t of physio)
      for (const i of t.items) {
        if (i.section === 'running') continue;
        const key = `${i.exerciseId}:${i.sidesOnly ?? ''}:${fmtPrescription(i.prescription)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(i);
      }
    return out;
  }, [physio]);
  return (
    <div className="stack">
      <Notice tone="info" icon="clipboard">
        {SAFETY.physioReminder}
      </Notice>

      <section className="card" aria-labelledby="px-title">
        <h2 id="px-title" style={{ marginBottom: 4 }}>
          Physiotherapy exercises
        </h2>
        <p className="small muted" style={{ marginBottom: 12 }}>
          {physio.map((t) => DAYS[t.weekday]).join(', ')}. Tap an exercise for the technique.
        </p>
        <ul className="list">
          {items.map((i) => (
            <ExerciseRow key={i.id} item={i} />
          ))}
        </ul>
      </section>

      <section className="card" aria-labelledby="pxs-title">
        <h2 id="pxs-title" style={{ marginBottom: 10 }}>
          Sessions
        </h2>
        <ul className="list">
          {physio.map((t) => (
            <li key={t.id} className="row between">
              <div>
                <div style={{ fontWeight: 600 }}>
                  {DAYS[t.weekday]}: {t.name}
                </div>
                <div className="small muted">{t.note ?? t.focus}</div>
              </div>
              <button className="btn small" onClick={() => start(t.id)} aria-label={`Start ${t.name} (${DAYS[t.weekday]})`}>
                <Icon name="play" /> Start
              </button>
            </li>
          ))}
        </ul>
      </section>

      <Notice tone="info">{SAFETY.noEscalation}</Notice>
      <Notice tone="alert" icon="alert">
        {SAFETY.clinicalReview} {SAFETY.kneeLoad}
      </Notice>
      <Notice tone="neutral" icon="info">
        {SAFETY.acl}
      </Notice>
    </div>
  );
}

function RunningTab() {
  const { state, update } = useStore();
  const toast = useToast();
  const today = useToday();
  const [sheet, setSheet] = useState<'up' | 'down' | null>(null);
  const [note, setNote] = useState('');
  const stages = state.programme.runningStages;
  const current = Math.min(state.settings.runningStage, stages.length - 1);
  const n = state.programme.runningIntervals;
  const rec = state.programme.runningRecoverySeconds;

  const runs = useMemo(
    () =>
      state.logs
        .filter((l) => l.status === 'completed')
        .flatMap((l) => l.entries.filter((e) => e.tracking === 'seconds' && !e.skipped).map((e) => ({ l, e })))
        .sort((a, b) => (a.l.date < b.l.date ? 1 : -1))
        .slice(0, 10),
    [state.logs],
  );
  const changes = state.changes.filter((c) => c.kind === 'running').slice().reverse();

  return (
    <div className="stack">
      <section className="card today-card" aria-labelledby="run-now">
        <span className="muted small">Current stage, Sundays</span>
        <div id="run-now" className="session-name" style={{ marginTop: 6 }}>
          {n} × {fmtSeconds(stages[current])} running
        </div>
        <div className="focus">Walk for {fmtSeconds(rec)} between intervals. Running stays at once a week.</div>
        <div className="grid-2" style={{ marginTop: 16 }}>
          <button className="btn" disabled={current === 0} onClick={() => setSheet('down')}>
            Go back a stage
          </button>
          <button className="btn primary" disabled={current >= stages.length - 1} onClick={() => setSheet('up')}>
            Physio permitted next stage
          </button>
        </div>
      </section>

      <Notice tone="warn" icon="shield">
        {SAFETY.running} The app never moves you up a stage on its own.
      </Notice>

      <section className="card" aria-labelledby="ladder-title">
        <h2 id="ladder-title" style={{ marginBottom: 10 }}>
          Running progression
        </h2>
        <ol className="ladder">
          {stages.map((s, i) => (
            <li key={s} className={i === current ? 'current' : i < current ? 'done' : ''} aria-current={i === current ? 'step' : undefined}>
              <span className="n">{i + 1}</span>
              <span>
                {n} × {fmtSeconds(s)} running
              </span>
              {i === current ? <Badge tone="info">Current</Badge> : i < current ? <Icon name="check" width={16} height={16} /> : <span />}
            </li>
          ))}
        </ol>
      </section>

      <section className="card" aria-labelledby="runs-title">
        <h2 id="runs-title" style={{ marginBottom: 10 }}>
          Recent runs
        </h2>
        {runs.length === 0 ? (
          <p className="small muted">Your Sunday intervals will appear here.</p>
        ) : (
          <ul className="list small">
            {runs.map(({ l, e }) => (
              <li key={e.id} className="row between" style={{ alignItems: 'flex-start' }}>
                <span>
                  {e.sets.filter((s) => s.done).length} × {fmtSeconds(e.prescription.repMax)}
                  {e.note && <span className="muted" style={{ display: 'block' }}>{e.note}</span>}
                  {(l.symptoms.kneePain ?? 0) > 0 && <span className="muted" style={{ display: 'block' }}>Knee pain {l.symptoms.kneePain}/10</span>}
                </span>
                <span className="faint" style={{ whiteSpace: 'nowrap' }}>
                  {l.date === today ? 'Today' : fmtShort(l.date)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {changes.length > 0 && (
        <section className="card">
          <h2 style={{ marginBottom: 10 }}>Stage changes</h2>
          <ul className="list small">
            {changes.map((c) => (
              <li key={c.id}>
                <div>{c.summary}</div>
                {c.reason && <div className="muted">“{c.reason}”</div>}
                <div className="faint xsmall">{fmtDateTime(c.at)}</div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {sheet && (
        <Sheet
          open
          onClose={() => setSheet(null)}
          title={sheet === 'up' ? `Move up to ${n} × ${fmtSeconds(stages[current + 1])}?` : `Go back to ${n} × ${fmtSeconds(stages[current - 1])}?`}
          footer={
            <>
              <button className="btn" onClick={() => setSheet(null)}>
                Cancel
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  const next = sheet === 'up' ? current + 1 : current - 1;
                  update((d) => setRunningStage(d, next, note.trim()));
                  toast(`Running set to ${n} × ${fmtSeconds(stages[next])}`);
                  setNote('');
                  setSheet(null);
                }}
              >
                {sheet === 'up' ? 'Move up' : 'Go back'}
              </button>
            </>
          }
        >
          <div className="stack">
            {sheet === 'up' ? (
              <Notice tone="warn">Only move up if the current stage is tolerated and your physiotherapist has permitted it.</Notice>
            ) : (
              <p className="muted small">Going back a stage is always fine if running is aggravating your knee.</p>
            )}
            <TextField label="Note (optional)" value={note} onChange={setNote} placeholder={sheet === 'up' ? 'e.g. Physio OK on 8 Dec' : 'e.g. Sore after last run'} />
          </div>
        </Sheet>
      )}
    </div>
  );
}

function ApprovalsTab() {
  const { state } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const list = activeApprovals(state);
  const history = state.changes.filter((c) => c.kind === 'approval').slice().reverse();
  return (
    <div className="stack">
      <Notice tone="warn" icon="shield">
        Only confirm an approval after your physiotherapist has agreed to it.
      </Notice>
      <section className="card">
        <ul className="list">
          {list.map((a) => (
            <li key={a.id}>
              <button className="switch" onClick={() => setOpen(a.id)} aria-label={`${a.label}: ${a.approved ? 'approved' : 'approval required'}. Change`}>
                <span className="grow">
                  <span style={{ display: 'block', fontWeight: 600 }}>{a.label}</span>
                  {a.note && (
                    <span className="small" style={{ display: 'block', marginTop: 2 }}>
                      “{a.note}”
                    </span>
                  )}
                  {a.updatedAt && <span className="xsmall faint">Updated {fmtDateTime(a.updatedAt)}</span>}
                </span>
                {a.approved ? (
                  <Badge tone="good" icon="shieldCheck">
                    Approved
                  </Badge>
                ) : (
                  <Badge tone="warn" icon="shield">
                    Approval required
                  </Badge>
                )}
              </button>
            </li>
          ))}
        </ul>
      </section>
      {history.length > 0 && (
        <section className="card">
          <h2 style={{ marginBottom: 10 }}>Approval history</h2>
          <ul className="list small">
            {history.map((c) => (
              <li key={c.id}>
                <div>{c.summary}</div>
                {c.reason && <div className="muted">“{c.reason}”</div>}
                <div className="faint xsmall">{fmtDateTime(c.at)}</div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ApprovalSheet approvalId={open} onClose={() => setOpen(null)} />
    </div>
  );
}
