import { useMemo, useState } from 'react';
import { useStore } from '../state/store';
import { activeLog, phaseForDate, usePlan, useToday } from '../state/selectors';
import { href, navigate } from '../state/router';
import { Icon } from '../components/Icon';
import { Badge, Notice, Progress } from '../components/ui';
import { CheckInSheet, ClinicalReminder, prescriptionLine } from '../components/domain';
import { useStartSession } from './Workout';
import { programmeWeekOf, summariseWeek, trainingOn, weekDates } from '../lib/schedule';
import { nextEntry, sessionProgress } from '../lib/entry';
import { itemPrescription, runningSeconds } from '../lib/session';
import { recentClinicalFlags, weeklyAverageWeight } from '../lib/stats';
import { addDays, diffDays, fmtDate, fmtLong, fmtShort, fmtWeekday, fromISO, startOfWeek } from '../lib/dates';
import { fmtNum, fmtSeconds } from '../lib/util';
import { DATA_NOTICE } from '../data/content';

export function DashboardPage() {
  const { state, upgraded, dismissUpgraded } = useStore();
  const today = useToday();
  const plan = usePlan();
  const start = useStartSession();
  const [checkinOpen, setCheckinOpen] = useState(false);
  const log = activeLog(state);
  const lastProgrammeChange = upgraded ? [...state.changes].reverse().find((c) => c.kind === 'programme') : undefined;
  const { programmeStart, programmeEnd } = state.settings;
  const { week, phase } = phaseForDate(state, today);
  const beforeStart = today < programmeStart;
  const afterEnd = !beforeStart && week === undefined;
  const lastPhaseWeek = state.programme.phases.filter((p) => p.label !== 'Review').length;

  const todays = trainingOn(plan, today);
  const thisWeek = beforeStart ? weekDates(programmeStart, 1) : Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(today), i));
  const weekSum = summariseWeek(plan, state.logs, thisWeek);
  const flags = useMemo(() => recentClinicalFlags(state.checkins, state.logs, today), [state.checkins, state.logs, today]);
  const checkin = state.checkins[today];
  const weights = weeklyAverageWeight(state.checkins);
  const lastWeek = weights.at(-1);
  const prevWeek = weights.at(-2);
  const nut = state.nutrition.entries.filter((f) => f.date === today);
  const protein = nut.reduce((a, f) => a + (f.protein ?? 0), 0);
  const kcal = nut.reduce((a, f) => a + (f.kcal ?? 0), 0);
  const backupAge = state.settings.lastBackupAt ? diffDays(state.settings.lastBackupAt.slice(0, 10), today) : null;
  const hasRealData = state.logs.some((l) => !l.demo) || Object.values(state.checkins).some((c) => !c.demo);
  const needsSetup = !state.profile.startWeightKg && !state.profile.medicalContext && state.assessments.length === 0 && state.logs.length === 0;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const name = state.profile.name.trim();
  const runSecs = runningSeconds(state);

  const phaseLine = beforeStart
    ? `Your programme starts ${fmtShort(programmeStart)}`
    : afterEnd
      ? `Programme finished${programmeEnd ? ` ${fmtDate(programmeEnd)}` : ''}. Set up the next one in Settings.`
      : phase?.label === 'Review'
        ? `Review week: ${phase.focus.toLowerCase()}`
        : `Week ${week} of ${lastPhaseWeek}: ${phase?.focus ?? ''}`;

  return (
    <>
      <header className="page-head">
        <div>
          <p className="muted small">{fmtLong(today)}</p>
          <h1 style={{ marginTop: 2 }}>
            {greeting}
            {name ? `, ${name}` : ''}
          </h1>
          <p className="sub">{phaseLine}</p>
        </div>
      </header>

      <div className="stack">
        {upgraded && (
          <Notice tone="good" icon="calendar" title="Your programme has been updated.">
            {lastProgrammeChange?.summary ?? `${state.programme.name}, ${state.programme.dates}`}. All your previous sessions, check-ins and test results are kept.
            <div style={{ marginTop: 8 }}>
              <button className="btn small" onClick={dismissUpgraded}>
                OK
              </button>
            </div>
          </Notice>
        )}

        <ClinicalReminder flags={flags} />

        {needsSetup && (
          <Notice tone="info" icon="upload" title="Set up this device.">
            Your personal details and test results are not stored in the app’s public code. If you have a setup or backup file, restore it in Settings to load them.{' '}
            <button className="btn small" style={{ marginTop: 8 }} onClick={() => navigate('settings', { section: 'data' })}>
              Restore a file
            </button>
          </Notice>
        )}

        {/* Today's session */}
        {log ? (
          <ActiveCard />
        ) : todays.length > 0 ? (
          todays.map((p) => {
            const first = p.template.items[0];
            const firstEx = first ? state.exercises[first.exerciseId] : undefined;
            const supersets = new Set(p.template.items.filter((i) => i.superset).map((i) => i.superset!.charAt(0))).size;
            return (
              <section className="card today-card" key={p.key} aria-label="Today's session">
                <div className="row between">
                  <span className="muted small">Today</span>
                  {p.status === 'completed' && (
                    <Badge tone="good" icon="check">
                      Completed
                    </Badge>
                  )}
                  {p.status === 'skipped' && <Badge tone="neutral">Skipped</Badge>}
                  {p.moved && p.status === 'planned' && <Badge tone="neutral">Moved from {fmtShort(p.originalDate)}</Badge>}
                </div>
                <div className="session-name" style={{ marginTop: 6 }}>
                  {p.template.name}
                </div>
                <div className="focus">{p.template.description ?? p.template.focus}</div>
                {p.status === 'planned' && (
                  <>
                    {p.template.kind === 'gym' ? (
                      <p className="small muted" style={{ marginTop: 12 }}>
                        7–10 minute warm-up, then {p.template.items.length} exercises{supersets ? ` including ${supersets} supersets` : ''}. About 65–75 minutes in all.
                      </p>
                    ) : (
                      p.template.note && (
                        <p className="small muted" style={{ marginTop: 12 }}>
                          {p.template.note}
                        </p>
                      )
                    )}
                    {firstEx && first && (
                      <p className="small" style={{ marginTop: 6 }}>
                        First up: <strong>{first.label ?? firstEx.name}</strong>, {prescriptionLine(itemPrescription(state, first, p.week), firstEx.tracking)}
                      </p>
                    )}
                    <button className="btn primary large block" style={{ marginTop: 16 }} onClick={() => start(p.templateId, p)}>
                      <Icon name="play" /> Start session
                    </button>
                  </>
                )}
                {p.status === 'completed' && p.logId && (
                  <a className="btn block" style={{ marginTop: 16 }} href={href('workout', { done: p.logId })}>
                    View summary
                  </a>
                )}
              </section>
            );
          })
        ) : (
          <section className="card today-card" aria-label="Today's session">
            <span className="muted small">Today</span>
            <div className="session-name" style={{ marginTop: 6 }}>
              {afterEnd || beforeStart ? 'No session planned' : 'Recovery'}
            </div>
            <div className="focus">Rest, comfortable walking and normal daily activity. A morning check-in is today’s job.</div>
            {(() => {
              const next = plan.find((p) => p.date > today && p.template.kind !== 'rest' && p.status === 'planned');
              return next ? (
                <p className="small muted" style={{ marginTop: 12 }}>
                  Next: {next.template.name} on {fmtShort(next.date)}
                </p>
              ) : null;
            })()}
          </section>
        )}

        {phase?.note && !log && (
          <Notice tone="info" icon="calendar">
            {phase.note}
          </Notice>
        )}

        {/* Week strip */}
        <section className="card" aria-labelledby="week-title">
          <div className="card-title">
            <h2 id="week-title">{beforeStart ? 'Week 1' : week ? (phase?.label === 'Review' ? 'Review week' : `Week ${programmeWeekOf(programmeStart, today)}`) : 'This week'}</h2>
            <a className="btn small ghost" href={href('calendar')}>
              Calendar <Icon name="chevronRight" />
            </a>
          </div>
          <div className="weekstrip">
            {thisWeek.map((d) => {
              const items = plan.filter((p) => p.date === d);
              const training = items.filter((p) => p.template.kind !== 'rest');
              const extra = state.logs.filter((l) => l.date === d && !l.plannedKey && l.status === 'completed').length;
              const allDone = training.length > 0 && training.every((p) => p.status === 'completed');
              const skipped = training.length > 0 && training.every((p) => p.status === 'skipped');
              const t = training[0]?.template;
              const letter = !t ? '' : t.kind === 'gym' ? t.name.replace('Gym ', '') : t.items.some((i) => i.runningStage) ? 'R' : 'P';
              return (
                <a key={d} className={`day${d === today ? ' today' : ''}`} href={href('calendar', { date: d })} aria-label={`${fmtLong(d)}: ${training.map((x) => `${x.template.name} ${x.status}`).join(', ') || 'rest'}`}>
                  <span className="dname">{fmtWeekday(d)}</span>
                  <span className="dnum">{fromISO(d).getDate()}</span>
                  <span className={`dot${allDone || extra ? ' done' : ''}${skipped ? ' skipped' : ''}${!training.length && !extra ? ' rest' : ''}${t?.kind === 'gym' ? ' gym' : ''}`}>
                    {allDone || extra ? <Icon name="check" /> : skipped ? <Icon name="minus" /> : letter}
                  </span>
                </a>
              );
            })}
          </div>
          <p className="xsmall faint" style={{ marginTop: 8 }}>
            A, B, C = gym sessions · P = physiotherapy · R = running and physiotherapy
          </p>
          <div className="grid-2" style={{ marginTop: 12 }}>
            <div>
              <div className="small muted">Gym sessions</div>
              <div style={{ fontWeight: 700, fontSize: 'var(--fs-l)' }} className="num">
                {weekSum.gymDone} of {weekSum.gymPlanned}
              </div>
              <Progress value={weekSum.gymPlanned ? weekSum.gymDone / weekSum.gymPlanned : 0} label="Gym sessions this week" />
            </div>
            <div>
              <div className="small muted">Physio sessions</div>
              <div style={{ fontWeight: 700, fontSize: 'var(--fs-l)' }} className="num">
                {weekSum.physioDone} of {weekSum.physioPlanned}
              </div>
              <Progress value={weekSum.physioPlanned ? weekSum.physioDone / weekSum.physioPlanned : 0} label="Physio sessions this week" />
            </div>
          </div>
        </section>

        {/* Check-in + stats */}
        <div className="grid-2">
          <button className="stat" style={{ textAlign: 'left' }} onClick={() => setCheckinOpen(true)}>
            <div className="label">Morning check-in</div>
            <div className="value">{checkin?.weightKg ? `${checkin.weightKg}` : checkin ? 'Done' : 'Log'}</div>
            <div className="hint">{checkin?.weightKg ? 'kg today' : checkin ? 'tap to edit' : 'weight, sleep, knee'}</div>
          </button>
          <a className="stat" href={href('progress', { tab: 'body' })} style={{ textDecoration: 'none' }}>
            <div className="label">Weekly average</div>
            <div className="value">{lastWeek ? lastWeek.average : '–'}</div>
            <div className="hint">
              {lastWeek && prevWeek ? `${lastWeek.average - prevWeek.average >= 0 ? '+' : ''}${fmtNum(lastWeek.average - prevWeek.average, 1)} kg vs previous week` : 'kg, from check-ins'}
            </div>
          </a>
          <a className="stat" href={href('physio', { tab: 'running' })} style={{ textDecoration: 'none' }}>
            <div className="label">Running stage</div>
            <div className="value">
              {state.programme.runningIntervals} × {fmtSeconds(runSecs)}
            </div>
            <div className="hint">Sundays, 30 s walks between</div>
          </a>
          {state.settings.nutritionEnabled && (
            <a className="stat" href={href('nutrition')} style={{ textDecoration: 'none' }}>
              <div className="label">Protein today</div>
              <div className="value">{fmtNum(protein)} g</div>
              <div className="hint">
                goal {state.nutrition.goals.proteinMin}–{state.nutrition.goals.proteinMax} g, {fmtNum(kcal)} kcal so far
              </div>
            </a>
          )}
        </div>

        <details className="card disclosure">
          <summary>
            <span>
              <span style={{ display: 'block', fontWeight: 650 }}>Programme rules</span>
              <span className="small muted">{state.programme.dates}</span>
            </span>
            <Icon name="chevronDown" className="chev" width={18} height={18} />
          </summary>
          <ul className="plain small" style={{ marginTop: 10 }}>
            {state.programme.rules.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <p className="small" style={{ marginTop: 10 }}>
            {state.programme.priorities}
          </p>
        </details>

        {hasRealData && (backupAge === null || backupAge >= 14) && (
          <Notice tone="warn" icon="download" title={backupAge === null ? 'No backup yet.' : `Last backup ${backupAge} days ago.`}>
            {DATA_NOTICE}{' '}
            <button className="btn small" style={{ marginTop: 8 }} onClick={() => navigate('settings', { section: 'data' })}>
              Back up now
            </button>
          </Notice>
        )}
      </div>

      <CheckInSheet open={checkinOpen} onClose={() => setCheckinOpen(false)} />
    </>
  );
}

function ActiveCard() {
  const { state } = useStore();
  const log = activeLog(state)!;
  const prog = sessionProgress(log);
  const next = nextEntry(log);
  return (
    <section className="card today-card" aria-label="Session in progress">
      <div className="row between">
        <span className="muted small">In progress</span>
        <Badge tone="info" icon="clock">
          Started {new Date(log.startedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
        </Badge>
      </div>
      <div className="session-name" style={{ marginTop: 6 }}>
        {log.templateName}
      </div>
      <div style={{ marginTop: 14 }}>
        <div className="row between small" style={{ marginBottom: 6 }}>
          <span className="muted">Completion</span>
          <span className="num">
            {prog.complete} of {prog.total} exercises
          </span>
        </div>
        <Progress value={prog.ratio} label="Session completion" />
      </div>
      {next && (
        <p style={{ marginTop: 14 }}>
          <span className="muted small">Next exercise</span>
          <br />
          <strong>
            {next.superset ? `${next.superset}. ` : ''}
            {next.name}
          </strong>{' '}
          <span className="muted small">{prescriptionLine(next.prescription, next.tracking)}</span>
        </p>
      )}
      <a className="btn primary large block" style={{ marginTop: 16 }} href={href('workout')}>
        Continue session
      </a>
    </section>
  );
}
