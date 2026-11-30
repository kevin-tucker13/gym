import { useEffect, useState } from 'react';
import type { PlannedSession } from '../types';
import { useStore } from '../state/store';
import { usePlan, useToday } from '../state/selectors';
import { href, navigate, useLocation } from '../state/router';
import { useToast } from '../state/toast';
import { Icon } from '../components/Icon';
import { Badge, PageHead, Sheet } from '../components/ui';
import { useStartSession } from './Workout';
import { phaseOf, programmeWeekOf, summariseWeek, unplannedLogsOn, weekDates } from '../lib/schedule';
import { movePlanned, setPlanNote, setPlanStatus } from '../lib/session';
import { addDays, fmtDayMonth, fmtLong, fmtShort, fmtWeekday, fromISO } from '../lib/dates';

export function CalendarPage() {
  const { state } = useStore();
  const today = useToday();
  const plan = usePlan();
  const { params } = useLocation();
  const { programmeStart, programmeWeeks, programmeEnd } = state.settings;
  const focusDate = params.get('date') ?? today;
  const clampWeek = (d: string) => Math.min(programmeWeeks, Math.max(1, programmeWeekOf(programmeStart, d)));
  const initialWeek = clampWeek(focusDate);
  const [week, setWeek] = useState(initialWeek);
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => setWeek(initialWeek), [initialWeek]);

  const dates = weekDates(programmeStart, week);
  const sum = summariseWeek(plan, state.logs, dates);
  const sel = selected ? plan.find((p) => p.key === selected) : undefined;
  const currentWeek = clampWeek(today);
  const phase = phaseOf(state, week);

  return (
    <>
      <PageHead title="Weekly calendar" sub={`${fmtDayMonth(dates[0])} – ${fmtDayMonth(programmeEnd && dates[6] > programmeEnd ? programmeEnd : dates[6])}`} />
      <div className="card" style={{ padding: 10 }}>
        <div className="row between">
          <button className="icon-btn" onClick={() => setWeek((w) => Math.max(1, w - 1))} disabled={week <= 1} aria-label="Previous week">
            <Icon name="chevronLeft" />
          </button>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontWeight: 700 }}>{phase?.label === 'Review' ? 'Review' : `Week ${week}`}</div>
            {phase && <div className="small">{phase.focus}</div>}
            <div className="xsmall muted">
              Gym {sum.gymDone}/{sum.gymPlanned}, physio {sum.physioDone}/{sum.physioPlanned}
              {sum.skipped ? `, ${sum.skipped} skipped` : ''}
            </div>
          </div>
          <button className="icon-btn" onClick={() => setWeek((w) => Math.min(programmeWeeks, w + 1))} disabled={week >= programmeWeeks} aria-label="Next week">
            <Icon name="chevronRight" />
          </button>
        </div>
        {week !== currentWeek && (
          <div style={{ textAlign: 'center', marginTop: 6 }}>
            <button className="btn small ghost" onClick={() => setWeek(currentWeek)}>
              Back to {today < programmeStart ? 'week 1' : 'this week'}
            </button>
          </div>
        )}
        {phase?.note && (
          <p className="small muted" style={{ margin: '8px 6px 2px', textAlign: 'center' }}>
            {phase.note}
          </p>
        )}
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        {dates.map((d) => {
          const items = plan.filter((p) => p.date === d);
          const extras = unplannedLogsOn(state.logs, d);
          const ended = programmeEnd && d > programmeEnd;
          return (
            <div key={d} className={`cal-day${d === today ? ' today' : ''}`}>
              <div className="cal-date">
                <div className="w">{fmtWeekday(d)}</div>
                <div className="d">{fromISO(d).getDate()}</div>
              </div>
              <div>
                {items.length === 0 && extras.length === 0 && (
                  <p className="small faint" style={{ paddingTop: 10 }}>
                    {ended ? (d === addDays(programmeEnd!, 1) ? `Programme ended ${fmtShort(programmeEnd!)}` : '') : 'Nothing planned'}
                  </p>
                )}
                {items.map((p) => (
                  <button
                    key={p.key}
                    className={`plan-item ${p.template.kind === 'rest' ? 'rest' : p.status}`}
                    onClick={() => setSelected(p.key)}
                    aria-label={`${p.template.name}, ${fmtLong(d)}, ${p.template.kind === 'rest' ? 'recovery day' : p.status}. Open actions`}
                  >
                    <span className={`kind-mark ${p.template.kind}`} aria-hidden="true" />
                    <span className="grow">
                      <span className="pname" style={{ display: 'block' }}>
                        {p.template.name}
                      </span>
                      <span className="pfocus" style={{ display: 'block' }}>
                        {p.template.focus}
                      </span>
                      {p.note && (
                        <span className="xsmall muted" style={{ display: 'flex', gap: 4, alignItems: 'center', marginTop: 4 }}>
                          <Icon name="note" width={13} height={13} /> {p.note}
                        </span>
                      )}
                    </span>
                    <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                      {p.template.kind !== 'rest' && <StatusBadge p={p} />}
                      {p.moved && <span className="xsmall faint">from {fmtWeekday(p.originalDate)}</span>}
                    </span>
                  </button>
                ))}
                {extras.map((l) => (
                  <a key={l.id} className="plan-item completed" href={href('workout', l.status === 'completed' ? { done: l.id } : undefined)} style={{ marginTop: 8, textDecoration: 'none', color: 'inherit' }}>
                    <span className={`kind-mark ${l.kind}`} aria-hidden="true" />
                    <span className="grow">
                      <span className="pname" style={{ display: 'block' }}>
                        {l.templateName}
                      </span>
                      <span className="pfocus">Extra session{l.demo ? ' (sample)' : ''}</span>
                    </span>
                    <Badge tone={l.status === 'completed' ? 'good' : 'info'} icon={l.status === 'completed' ? 'check' : 'clock'}>
                      {l.status === 'completed' ? 'Done' : 'In progress'}
                    </Badge>
                  </a>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <p className="small faint" style={{ marginTop: 12 }}>
        Tap a session to start it, mark it complete, skip it, move it to another day or add a note. If the gym is closed, move or skip the session rather than doubling up.
      </p>

      {sel && <PlanSheet p={sel} onClose={() => setSelected(null)} />}
    </>
  );
}

function StatusBadge({ p }: { p: PlannedSession }) {
  const { state } = useStore();
  const inProgress = p.logId && state.logs.some((l) => l.id === p.logId && l.status === 'in-progress');
  if (inProgress)
    return (
      <Badge tone="info" icon="clock">
        In progress
      </Badge>
    );
  if (p.status === 'completed')
    return (
      <Badge tone="good" icon="check">
        Done
      </Badge>
    );
  if (p.status === 'skipped') return <Badge tone="neutral">Skipped</Badge>;
  return <Badge tone="neutral">Planned</Badge>;
}

function PlanSheet({ p, onClose }: { p: PlannedSession; onClose: () => void }) {
  const { state, update } = useStore();
  const toast = useToast();
  const today = useToday();
  const start = useStartSession();
  const [note, setNote] = useState(p.note);
  const [moveDate, setMoveDate] = useState(p.date);
  useEffect(() => setMoveDate(p.date), [p.date]);
  const week = weekDates(state.settings.programmeStart, p.week);
  const isRest = p.template.kind === 'rest';
  const log = p.logId ? state.logs.find((l) => l.id === p.logId) : undefined;

  const saveNote = () => {
    if (note !== p.note) update((d) => setPlanNote(d, p.key, note));
  };
  const close = () => {
    saveNote();
    onClose();
  };

  return (
    <Sheet open onClose={close} title={`${p.template.name}, ${fmtShort(p.date)}`}>
      <div className="stack-lg">
        <p className="muted small">{p.template.description ?? p.template.focus}</p>

        {!isRest && (
          <div className="stack">
            {log?.status === 'in-progress' ? (
              <button
                className="btn primary block"
                onClick={() => {
                  saveNote();
                  navigate('workout');
                }}
              >
                <Icon name="play" /> Continue session
              </button>
            ) : log?.status === 'completed' ? (
              <button
                className="btn block"
                onClick={() => {
                  saveNote();
                  navigate('workout', { done: log.id });
                }}
              >
                View logged session
              </button>
            ) : (
              <button
                className="btn primary block"
                onClick={() => {
                  saveNote();
                  void start(p.templateId, p);
                }}
              >
                <Icon name="play" /> {p.date === today ? 'Start session' : 'Start now (moves it to today)'}
              </button>
            )}
            <div className="grid-2">
              {p.status !== 'completed' ? (
                <button
                  className="btn"
                  onClick={() => {
                    update((d) => setPlanStatus(d, p.key, 'completed'));
                    toast('Marked complete');
                    close();
                  }}
                >
                  <Icon name="check" /> Mark complete
                </button>
              ) : (
                <button
                  className="btn"
                  onClick={() => {
                    update((d) => setPlanStatus(d, p.key, 'planned'));
                    close();
                  }}
                >
                  <Icon name="restart" /> Mark not done
                </button>
              )}
              {p.status !== 'skipped' ? (
                <button
                  className="btn"
                  onClick={() => {
                    update((d) => setPlanStatus(d, p.key, 'skipped'));
                    toast('Session skipped');
                    close();
                  }}
                >
                  <Icon name="skip" /> Skip
                </button>
              ) : (
                <button
                  className="btn"
                  onClick={() => {
                    update((d) => setPlanStatus(d, p.key, 'planned'));
                    close();
                  }}
                >
                  <Icon name="restart" /> Unskip
                </button>
              )}
            </div>
            {p.status === 'completed' && !log && <p className="xsmall faint">Marked complete without a logged workout.</p>}
          </div>
        )}

        {!isRest && (
          <div>
            <span className="field-label">Move to another day</span>
            <div className="chips" role="group" aria-label="Move to a day this week">
              {week.map((d) => (
                <button
                  key={d}
                  type="button"
                  className="chip compact"
                  aria-pressed={p.date === d}
                  onClick={() => {
                    update((s) => movePlanned(s, p, d));
                    toast(`Moved to ${fmtShort(d)}`);
                  }}
                >
                  {fmtWeekday(d)}
                </button>
              ))}
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              <input className="input" type="date" value={moveDate} onChange={(e) => setMoveDate(e.target.value)} aria-label="Move to date" />
              <button
                className="btn"
                disabled={!moveDate || moveDate === p.date}
                onClick={() => {
                  update((s) => movePlanned(s, p, moveDate));
                  toast(`Moved to ${fmtShort(moveDate)}`);
                }}
              >
                <Icon name="move" /> Move
              </button>
            </div>
            {p.moved && (
              <button
                className="btn small ghost"
                style={{ marginTop: 8 }}
                onClick={() => {
                  update((s) => movePlanned(s, p, p.originalDate));
                  setMoveDate(p.originalDate);
                }}
              >
                Return to {fmtShort(p.originalDate)}
              </button>
            )}
          </div>
        )}

        <label className="field">
          <span>Note</span>
          <textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} onBlur={saveNote} placeholder={isRest ? 'Walk, mobility, how you feel' : 'e.g. Gym closed, moved to Saturday'} />
        </label>
      </div>
    </Sheet>
  );
}
