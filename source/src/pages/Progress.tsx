import { useEffect, useMemo, useState } from 'react';
import type { AssessmentMeasure, AssessmentResult, AssessmentTest, MuscleGroup, PhotoMeta, Side } from '../types';
import { LEG_MUSCLES } from '../types';
import { useStore } from '../state/store';
import { useToday } from '../state/selectors';
import { navigate, useLocation } from '../state/router';
import { useToast } from '../state/toast';
import { useConfirm } from '../state/confirm';
import { Icon } from '../components/Icon';
import { Badge, Chips, Notice, NumberField, PageHead, Segmented, Sheet, TextField } from '../components/ui';
import { CheckInSheet, ClinicalReminder } from '../components/domain';
import { BarChart, LineChart, VolumeBars, type LineSeries, type VolumeRow } from '../components/Charts';
import { exerciseHistory, personalBests, recentClinicalFlags, setsPerMuscle, sortedCheckins, weeklyAverageWeight, weeklyTraining } from '../lib/stats';
import { fmtPct, MEASURE_LABEL, measureUnit, resultSymmetry } from '../lib/symmetry';
import { describeSets } from '../lib/entry';
import { programmeWeekOf } from '../lib/schedule';
import { addDays, diffDays, fmtDate, fmtDayMonth, fmtShort, startOfWeek, todayISO } from '../lib/dates';
import { fmtKg, fmtNum, fmtSeconds, uid } from '../lib/util';
import { deletePhoto, fileToScaledDataUrl, getPhoto, putPhoto } from '../lib/photos';
import { SAFETY } from '../data/content';

type Tab = 'strength' | 'training' | 'body' | 'clinical';

export function ProgressPage() {
  const { params } = useLocation();
  const p = params.get('tab') as Tab | null;
  const [tab, setTab] = useState<Tab>(p && ['strength', 'training', 'body', 'clinical'].includes(p) ? p : 'strength');
  return (
    <>
      <PageHead title="Progress" sub="Trends from what you log. Descriptive only, never a diagnosis." />
      <Segmented
        label="Progress sections"
        value={tab}
        onChange={(v) => {
          setTab(v);
          navigate('progress', { tab: v });
        }}
        options={[
          { value: 'strength', label: 'Strength' },
          { value: 'training', label: 'Training' },
          { value: 'body', label: 'Body' },
          { value: 'clinical', label: 'Tests' },
        ]}
      />
      {tab === 'strength' && <StrengthTab />}
      {tab === 'training' && <TrainingTab />}
      {tab === 'body' && <BodyTab />}
      {tab === 'clinical' && <ClinicalTab />}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Strength                                                            */
/* ------------------------------------------------------------------ */

function StrengthTab() {
  const { state } = useStore();
  const logged = useMemo(() => new Set(state.logs.flatMap((l) => l.entries.filter((e) => e.sets.some((s) => s.done)).map((e) => e.exerciseId))), [state.logs]);
  const all = Object.values(state.exercises);
  const groups = [
    { label: 'Gym programme', items: all.filter((e) => !e.archived && e.domain === 'gym') },
    { label: 'Physiotherapy and running', items: all.filter((e) => !e.archived && e.domain !== 'gym') },
    { label: 'Previous programme', items: all.filter((e) => e.archived && logged.has(e.id)) },
  ].filter((g) => g.items.length);
  const [id, setId] = useState(() => groups[0]?.items.find((e) => e.id === 'db-split-squat')?.id ?? groups[0]?.items[0]?.id);
  const ex = state.exercises[id];
  const history = useMemo(() => exerciseHistory(state.logs, id), [state.logs, id]);
  const pbs = useMemo(() => personalBests(state.logs, id), [state.logs, id]);
  if (!ex) return null;
  const lr = ex.sides === 'lr';
  const weighted = ex.tracking === 'weight-reps';
  const seconds = ex.tracking === 'seconds';
  const unit = seconds ? 's' : weighted ? 'kg' : 'reps';

  const topSeries: LineSeries[] = lr
    ? (['L', 'R'] as Side[])
        .map((s, i) => ({
          name: s === 'L' ? 'Left' : 'Right',
          color: i ? 'var(--series-2)' : 'var(--series-1)',
          points: history.filter((h) => h.sideTop[s]).map((h) => ({ x: h.date, y: (weighted ? h.sideTop[s]!.weight : h.sideTop[s]!.reps) ?? 0 })),
        }))
        .filter((s) => s.points.length)
    : [{ name: weighted ? 'Top set weight' : seconds ? 'Longest interval' : 'Best set reps', color: 'var(--series-1)', points: history.map((h) => ({ x: h.date, y: (weighted ? h.topWeight : h.topReps) ?? 0 })) }];

  return (
    <div className="stack">
      <label className="field">
        <span>Exercise</span>
        <select className="input" value={id} onChange={(e) => setId(e.target.value)}>
          {groups.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.items.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                  {logged.has(e.id) ? '' : ' (no logs yet)'}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>

      {ex.domain !== 'gym' && (
        <Notice tone="info" icon="clipboard">
          Clinician-controlled. This chart shows what you did; it is not a target to beat.
        </Notice>
      )}
      {lr && <p className="small muted">Left and right are shown separately, including left-only sets.</p>}

      <div className="grid-2">
        <div className="stat">
          <div className="label">{weighted ? 'Heaviest set' : seconds ? 'Longest interval' : 'Most reps'}</div>
          <div className="value">{weighted ? (pbs.heaviest ? fmtKg(pbs.heaviest.weight) : '–') : seconds ? fmtSeconds(pbs.mostReps?.reps) : (pbs.mostReps?.reps ?? '–')}</div>
          <div className="hint">{weighted && pbs.heaviest ? `× ${pbs.heaviest.reps}, ${fmtShort(pbs.heaviest.date)}` : pbs.mostReps ? fmtShort(pbs.mostReps.date) : 'no logs yet'}</div>
        </div>
        <div className="stat">
          <div className="label">Sessions</div>
          <div className="value">{history.length}</div>
          <div className="hint">{history.length ? `since ${fmtShort(history[0].date)}` : 'logged'}</div>
        </div>
        {weighted && ex.progression === 'double' && (
          <>
            <div className="stat">
              <div className="label">Best estimated 1RM</div>
              <div className="value">{pbs.bestE1rm ? fmtKg(pbs.bestE1rm.value, false) : '–'}</div>
              <div className="hint">{pbs.bestE1rm ? `from ${fmtKg(pbs.bestE1rm.weight)} × ${pbs.bestE1rm.reps}` : 'kg, estimated from sets of 1–12'}</div>
            </div>
            <div className="stat">
              <div className="label">Best session volume</div>
              <div className="value">{pbs.bestSessionVolume ? fmtNum(pbs.bestSessionVolume.volume) : '–'}</div>
              <div className="hint">{pbs.bestSessionVolume ? `kg, ${fmtShort(pbs.bestSessionVolume.date)}` : 'kg × reps'}</div>
            </div>
          </>
        )}
      </div>

      <section className="card">
        <h2 style={{ marginBottom: 10 }}>{weighted ? 'Top set weight per session' : seconds ? 'Interval length per session' : 'Best set reps per session'}</h2>
        <LineChart series={topSeries} label={`${ex.name} ${weighted ? 'top set weight' : seconds ? 'interval length' : 'reps'}`} unit={unit} emptyText="Log this exercise to see its trend." />
      </section>

      {weighted && ex.progression === 'double' && history.some((h) => h.bestE1rm) && (
        <section className="card">
          <h2>Estimated strength</h2>
          <p className="small muted" style={{ margin: '4px 0 10px' }}>
            Epley estimate from your best set each session. Useful for comparing sessions with different reps; it is not a test result.
          </p>
          <LineChart series={[{ name: 'Estimated 1RM', color: 'var(--series-3)', points: history.filter((h) => h.bestE1rm).map((h) => ({ x: h.date, y: h.bestE1rm! })) }]} label={`${ex.name} estimated 1RM`} unit="kg" />
        </section>
      )}

      {weighted && (
        <section className="card">
          <h2 style={{ marginBottom: 10 }}>Volume per session</h2>
          <BarChart categories={history.map((h) => fmtDayMonth(h.date))} series={[{ name: 'Volume', color: 'var(--series-1)', values: history.map((h) => h.volume) }]} label={`${ex.name} volume per session`} yFormat={(v) => `${fmtNum(v)} kg`} />
        </section>
      )}

      <section className="card">
        <h2 style={{ marginBottom: 10 }}>History</h2>
        {history.length === 0 ? (
          <p className="small muted">No sessions logged yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Sets</th>
                  <th>Plan</th>
                </tr>
              </thead>
              <tbody>
                {[...history].reverse().map((h) => (
                  <tr key={h.logId + h.entry.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{fmtDayMonth(h.date)}</td>
                    <td>{describeSets(h.entry.sets, h.entry.tracking)}</td>
                    <td className="faint" style={{ whiteSpace: 'nowrap' }}>
                      {h.entry.prescription.sets}×{h.entry.prescription.repMin}
                      {h.entry.prescription.repMax > h.entry.prescription.repMin ? `–${h.entry.prescription.repMax}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Training load                                                       */
/* ------------------------------------------------------------------ */

export const MUSCLE_LABEL: Record<MuscleGroup, string> = {
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  glutes: 'Glutes',
  calves: 'Calves',
  chest: 'Chest',
  back: 'Back',
  shoulders: 'Front delts',
  'side-delts': 'Side delts',
  'rear-delts': 'Rear delts',
  biceps: 'Biceps',
  triceps: 'Triceps',
  abs: 'Abs',
};

function TrainingTab() {
  const { state } = useStore();
  const today = useToday();
  const [includePhysio, setIncludePhysio] = useState(false);
  const { programmeStart } = state.settings;
  const thisWeekStart = startOfWeek(today < programmeStart ? programmeStart : today);
  const [ws, setWs] = useState(thisWeekStart);
  const firstLog = state.logs.reduce<string | null>((m, l) => (m === null || l.date < m ? l.date : m), null);
  const from = startOfWeek([firstLog ?? today, programmeStart].sort()[0]);
  const weeksSpan = Math.max(1, Math.floor(diffDays(from, startOfWeek(today > programmeStart ? today : programmeStart)) / 7) + 1);
  const weeks = useMemo(() => weeklyTraining(state.logs, from, Math.min(weeksSpan, 26)), [state.logs, from, weeksSpan]);
  const muscle = useMemo(() => setsPerMuscle(state.logs, state.exercises, ws, addDays(ws, 6), includePhysio), [state.logs, state.exercises, ws, includePhysio]);
  const priorities = new Set(state.profile.priorityMuscles);
  const labels = weeks.map((w) => fmtDayMonth(w.weekStart));
  const changes = state.changes.filter((c) => c.kind !== 'approval').slice().reverse();
  const week = programmeWeekOf(programmeStart, ws);

  const rows: VolumeRow[] = [];
  const targets = state.programme.volumeTargets;
  const listed = new Set(targets.map((t) => t.muscle));
  for (const t of targets) {
    const v = muscle[t.muscle];
    if (LEG_MUSCLES.includes(t.muscle)) {
      rows.push({ label: `${MUSCLE_LABEL[t.muscle]} left`, value: v.L, target: t.left ?? t.sets, emphasis: priorities.has(t.muscle) });
      rows.push({ label: `${MUSCLE_LABEL[t.muscle]} right`, value: v.R, target: t.right ?? t.sets, emphasis: priorities.has(t.muscle) });
    } else rows.push({ label: MUSCLE_LABEL[t.muscle], value: v.total, target: t.sets, targetMax: t.setsMax, emphasis: priorities.has(t.muscle) });
  }
  for (const [m, v] of Object.entries(muscle) as [MuscleGroup, (typeof muscle)[MuscleGroup]][]) {
    if (!listed.has(m) && v.total > 0) rows.push({ label: MUSCLE_LABEL[m], value: v.total });
  }

  return (
    <div className="stack">
      <section className="card">
        <div className="card-title">
          <h2>Weekly sets vs plan</h2>
          <div className="row" style={{ gap: 2 }}>
            <button className="icon-btn" onClick={() => setWs(addDays(ws, -7))} aria-label="Previous week">
              <Icon name="chevronLeft" />
            </button>
            <button className="icon-btn" onClick={() => setWs(addDays(ws, 7))} disabled={ws >= thisWeekStart} aria-label="Next week">
              <Icon name="chevronRight" />
            </button>
          </div>
        </div>
        <p className="small muted" style={{ marginBottom: 10 }}>
          Week of {fmtShort(ws)}
          {week >= 1 && week <= state.settings.programmeWeeks ? ` (programme week ${week})` : ''}. Completed direct working sets; leg muscles are counted per leg. Marks show your planned sets for weeks 3–5.
          {week >= 1 && week <= 2 ? ' Weeks 1–2 plan two sets on the heavy leg lifts, so leg totals sit lower.' : ''}
        </p>
        <Chips
          label="Include physiotherapy sets"
          allowClear={false}
          options={[
            { value: 'gym', label: 'Gym only' },
            { value: 'all', label: 'Gym and physio' },
          ]}
          value={includePhysio ? 'all' : 'gym'}
          onChange={(v) => setIncludePhysio(v === 'all')}
        />
        <div style={{ marginTop: 12 }}>
          <VolumeBars rows={rows} />
        </div>
        <p className="xsmall faint" style={{ marginTop: 10 }}>
          {state.programme.volumeNote}
        </p>
      </section>

      <section className="card">
        <h2 style={{ marginBottom: 10 }}>Sessions per week</h2>
        <BarChart
          categories={labels}
          series={[
            { name: 'Gym', color: 'var(--series-1)', values: weeks.map((w) => w.gymSessions) },
            { name: 'Physio', color: 'var(--series-3)', values: weeks.map((w) => w.physioSessions) },
          ]}
          label="Sessions per week"
          emptyText="Completed sessions will appear here."
        />
      </section>

      <section className="card">
        <h2 style={{ marginBottom: 10 }}>Gym volume per week</h2>
        <BarChart categories={labels} series={[{ name: 'Volume', color: 'var(--series-1)', values: weeks.map((w) => w.volume) }]} label="Gym volume per week" yFormat={(v) => `${fmtNum(v)} kg`} emptyText="Total load lifted (kg × reps) will appear here." />
      </section>

      <section className="card">
        <h2 style={{ marginBottom: 10 }}>Duration and difficulty</h2>
        <LineChart
          series={[
            { name: 'Gym', color: 'var(--series-1)', points: weeks.filter((w) => w.avgDuration !== null).map((w) => ({ x: w.weekStart, y: Math.round(w.avgDuration!) })) },
            { name: 'Physio', color: 'var(--series-3)', points: weeks.filter((w) => w.avgPhysioDuration !== null).map((w) => ({ x: w.weekStart, y: Math.round(w.avgPhysioDuration!) })) },
          ]}
          label="Average session duration per week"
          unit="min"
          height={160}
          emptyText="Session durations will appear here."
        />
        <div style={{ marginTop: 14 }}>
          <LineChart
            series={[{ name: 'Average difficulty', color: 'var(--series-2)', points: weeks.filter((w) => w.avgDifficulty !== null).map((w) => ({ x: w.weekStart, y: Math.round(w.avgDifficulty! * 10) / 10 })) }]}
            label="Average session difficulty per week (1–10)"
            height={160}
            emptyText="Session difficulty ratings will appear here."
          />
        </div>
      </section>

      <section className="card">
        <h2>Programme changes</h2>
        <p className="small muted" style={{ margin: '4px 0 10px' }}>
          Programme and prescription changes are recorded here, separately from what you performed. Past sessions keep the prescription that applied on the day.
        </p>
        {changes.length === 0 ? (
          <p className="small faint">No changes yet. Edit prescriptions in Settings › Edit programme.</p>
        ) : (
          <ul className="list small">
            {changes.map((c) => (
              <li key={c.id}>
                <div style={{ fontWeight: 600 }}>{c.summary}</div>
                {c.before && <div className="muted">Before: {c.before}</div>}
                {c.after && <div>After: {c.after}</div>}
                {c.reason && <div className="muted">{c.kind === 'programme' ? c.reason : `“${c.reason}”`}</div>}
                <div className="faint xsmall">{new Date(c.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Body composition and recovery                                       */
/* ------------------------------------------------------------------ */

function BodyTab() {
  const { state } = useStore();
  const today = useToday();
  const [checkin, setCheckin] = useState<string | null>(null);
  const list = useMemo(() => sortedCheckins(state.checkins), [state.checkins]);
  const weekly = useMemo(() => weeklyAverageWeight(state.checkins), [state.checkins]);
  const flags = useMemo(() => recentClinicalFlags(state.checkins, state.logs, today), [state.checkins, state.logs, today]);
  const pts = (k: keyof (typeof list)[number]) => list.filter((c) => typeof c[k] === 'number').map((c) => ({ x: c.date, y: c[k] as number }));
  const gw = list.filter((c) => (c.givingWay ?? 0) > 0 || c.locking);

  return (
    <div className="stack">
      <ClinicalReminder flags={flags} />
      <button className="btn primary block" onClick={() => setCheckin(today)}>
        <Icon name="plus" /> {state.checkins[today] ? 'Edit today’s check-in' : 'Log today’s check-in'}
      </button>

      <section className="card">
        <h2 style={{ marginBottom: 10 }}>Morning body weight</h2>
        <LineChart
          series={[
            { name: 'Daily', color: 'var(--series-1)', points: pts('weightKg'), dotsOnly: true },
            { name: 'Weekly average', color: 'var(--series-2)', points: weekly.map((w) => ({ x: addDays(w.weekStart, 3), y: w.average })) },
          ]}
          label="Morning body weight"
          unit="kg"
          emptyText="Log your morning weight to see a trend."
        />
        {weekly.length > 0 && (
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="data">
              <thead>
                <tr>
                  <th>Week of</th>
                  <th className="r">Average</th>
                  <th className="r">Change</th>
                  <th className="r">Days</th>
                </tr>
              </thead>
              <tbody>
                {[...weekly]
                  .reverse()
                  .slice(0, 8)
                  .map((w, i, arr) => {
                    const prev = arr[i + 1];
                    const delta = prev ? Math.round((w.average - prev.average) * 10) / 10 : null;
                    return (
                      <tr key={w.weekStart}>
                        <td>{fmtDayMonth(w.weekStart)}</td>
                        <td className="r">{w.average} kg</td>
                        <td className="r">{delta === null ? '–' : `${delta > 0 ? '+' : ''}${delta} kg`}</td>
                        <td className="r">{w.count}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        )}
        <p className="xsmall faint" style={{ marginTop: 8 }}>
          Daily weight moves with water, food and sleep; the weekly average is the steadier signal.
          {state.profile.startWeightKg ? ` Starting weight ${state.profile.startWeightKg} kg.` : ''}
        </p>
      </section>

      <section className="card">
        <h2 style={{ marginBottom: 10 }}>Measurements</h2>
        <LineChart series={[{ name: 'Waist', color: 'var(--series-1)', points: pts('waistCm') }]} label="Waist" unit="cm" height={150} emptyText="Add waist measurements in a check-in." />
        <div style={{ marginTop: 14 }}>
          <LineChart
            series={[
              { name: 'Left arm', color: 'var(--series-1)', points: pts('armLCm') },
              { name: 'Right arm', color: 'var(--series-2)', points: pts('armRCm') },
            ]}
            label="Arm measurements"
            unit="cm"
            height={150}
            emptyText="Add arm measurements in a check-in."
          />
        </div>
      </section>

      <section className="card">
        <h2 style={{ marginBottom: 10 }}>Recovery</h2>
        <LineChart series={[{ name: 'Sleep', color: 'var(--series-1)', points: pts('sleepH') }]} label="Sleep" unit="h" height={150} emptyText="Sleep from check-ins will appear here." />
        <div style={{ marginTop: 14 }}>
          <LineChart series={[{ name: 'Energy', color: 'var(--series-3)', points: pts('energy') }]} label="Energy (1–5)" height={150} zeroBased emptyText="Energy ratings will appear here." />
        </div>
      </section>

      <section className="card">
        <h2 style={{ marginBottom: 10 }}>Knee and shoulder symptoms</h2>
        <LineChart
          series={[
            { name: 'Knee pain', color: 'var(--series-1)', points: pts('kneePain') },
            { name: 'Shoulder', color: 'var(--series-2)', points: pts('shoulder') },
          ]}
          label="Symptom scores (0–10)"
          zeroBased
          height={160}
          emptyText="Symptom scores from check-ins will appear here."
        />
        <div style={{ marginTop: 14 }}>
          <BarChart
            categories={gw.map((c) => fmtDayMonth(c.date))}
            series={[{ name: 'Giving-way episodes', color: 'var(--series-2)', values: gw.map((c) => c.givingWay ?? 0) }]}
            label="Giving-way episodes"
            height={140}
            emptyText="No giving-way episodes recorded."
          />
        </div>
        <div style={{ marginTop: 12 }}>
          <Notice tone="alert" icon="alert">
            {SAFETY.clinicalReview}
          </Notice>
        </div>
      </section>

      <Photos />

      <section className="card">
        <h2 style={{ marginBottom: 10 }}>Check-in log</h2>
        {list.length === 0 ? (
          <p className="small muted">No check-ins yet.</p>
        ) : (
          <ul className="list small">
            {[...list]
              .reverse()
              .slice(0, 30)
              .map((c) => (
                <li key={c.date}>
                  <button className="switch" onClick={() => setCheckin(c.date)} aria-label={`Edit check-in for ${fmtDate(c.date)}`}>
                    <span className="grow">
                      <span style={{ fontWeight: 600 }}>{fmtShort(c.date)}</span> {c.demo && <Badge tone="neutral">Sample</Badge>}
                      <span className="muted" style={{ display: 'block' }}>
                        {[
                          c.weightKg ? `${c.weightKg} kg` : null,
                          c.sleepH ? `${c.sleepH} h sleep` : null,
                          typeof c.kneePain === 'number' ? `knee ${c.kneePain}/10` : null,
                          c.kneeSwelling && c.kneeSwelling !== 'none' ? `${c.kneeSwelling} swelling` : null,
                          c.givingWay ? `${c.givingWay} giving way` : null,
                          c.locking ? 'locking' : null,
                          typeof c.energy === 'number' ? `energy ${c.energy}/5` : null,
                        ]
                          .filter(Boolean)
                          .join(', ')}
                      </span>
                    </span>
                    <Icon name="edit" width={16} height={16} />
                  </button>
                </li>
              ))}
          </ul>
        )}
      </section>

      <CheckInSheet open={!!checkin} date={checkin ?? undefined} onClose={() => setCheckin(null)} />
    </div>
  );
}

function Photos() {
  const { state, update } = useStore();
  const confirm = useConfirm();
  const toast = useToast();
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const photos = [...state.photos].sort((a, b) => (a.date < b.date ? 1 : -1));

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const next: Record<string, string> = {};
      for (const p of state.photos) {
        try {
          const d = await getPhoto(p.id);
          if (d) next[p.id] = d;
        } catch {
          /* missing */
        }
      }
      if (!cancelled) setUrls(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [state.photos]);

  const add = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const dataUrl = await fileToScaledDataUrl(file);
      const meta: PhotoMeta = { id: uid('ph'), date: todayISO(), createdAt: new Date().toISOString() };
      await putPhoto(meta.id, dataUrl);
      update((d) => d.photos.push(meta));
      toast('Photo saved on this device');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The photo could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <div className="card-title">
        <h2>Progress photos</h2>
        <label className="btn small" style={{ cursor: 'pointer' }}>
          <Icon name="camera" /> {busy ? 'Saving…' : 'Add photo'}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void add(f);
            }}
          />
        </label>
      </div>
      <p className="small muted" style={{ marginBottom: 10 }}>
        Optional. Stored only on this device and included in backups only if you choose.
      </p>
      {error && <Notice tone="alert">{error}</Notice>}
      {photos.length === 0 ? (
        <p className="small faint">No photos yet.</p>
      ) : (
        <div className="photo-grid">
          {photos.map((p) => (
            <figure key={p.id}>
              {urls[p.id] ? <img src={urls[p.id]} alt={`Progress photo, ${fmtDate(p.date)}`} /> : <div className="chart-empty">Missing</div>}
              <figcaption className="row between">
                <span>{fmtDayMonth(p.date)}</span>
                <button
                  className="btn ghost small"
                  style={{ minHeight: 28, padding: '0 6px' }}
                  onClick={async () => {
                    if (!(await confirm({ title: 'Delete this photo?', confirmLabel: 'Delete photo', danger: true }))) return;
                    await deletePhoto(p.id).catch(() => undefined);
                    update((d) => (d.photos = d.photos.filter((x) => x.id !== p.id)));
                  }}
                  aria-label={`Delete photo from ${fmtDate(p.date)}`}
                >
                  <Icon name="trash" width={14} height={14} />
                </button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Clinical assessments                                                */
/* ------------------------------------------------------------------ */

function ClinicalTab() {
  const { state, update } = useStore();
  const [editing, setEditing] = useState<AssessmentResult | 'new' | null>(null);
  const [newTest, setNewTest] = useState(false);
  const involved = state.settings.involvedSide;

  return (
    <div className="stack">
      <Notice tone="info" icon="clipboard" title="Clinical assessment results.">
        {SAFETY.symmetry} {SAFETY.noRetest}
      </Notice>

      {state.assessmentTests.map((t) => (
        <TestCard key={t.id} test={t} involved={involved} onEdit={(r) => setEditing(r)} />
      ))}

      <div className="grid-2">
        <button className="btn primary" onClick={() => setEditing('new')}>
          <Icon name="plus" /> Add result
        </button>
        <button className="btn" onClick={() => setNewTest(true)}>
          <Icon name="plus" /> Add test type
        </button>
      </div>
      <p className="xsmall faint">
        Ratios use {involved === 'L' ? 'left' : 'right'} (involved side) ÷ {involved === 'L' ? 'right' : 'left'} × 100. Change the involved side in Settings.
      </p>

      {editing && (
        <ResultSheet
          initial={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onDelete={(id) => {
            update((d) => (d.assessments = d.assessments.filter((a) => a.id !== id)));
            setEditing(null);
          }}
        />
      )}
      {newTest && <TestSheet onClose={() => setNewTest(false)} />}
    </div>
  );
}

function TestCard({ test, involved, onEdit }: { test: AssessmentTest; involved: Side; onEdit: (r: AssessmentResult) => void }) {
  const { state } = useStore();
  const results = state.assessments.filter((a) => a.testId === test.id).sort((a, b) => (a.date < b.date ? -1 : 1));
  const measures = (['max', 'endurance'] as AssessmentMeasure[]).filter((m) => results.some((r) => r.measure === m));
  return (
    <section className="card" aria-labelledby={`test-${test.id}`}>
      <h2 id={`test-${test.id}`}>{test.name}</h2>
      {test.caveat && (
        <div style={{ marginTop: 8 }}>
          <Notice tone="warn" icon="info">
            {test.caveat}
          </Notice>
        </div>
      )}
      {results.length === 0 && (
        <p className="small muted" style={{ marginTop: 8 }}>
          No results yet.
        </p>
      )}
      {measures.map((m) => {
        const rs = results.filter((r) => r.measure === m);
        const unit = m === 'max' ? 'kg' : 'reps';
        const sym = rs.map((r) => ({ r, s: resultSymmetry(r, test, involved) }));
        return (
          <div key={m} style={{ marginTop: 14 }}>
            <h3 style={{ marginBottom: 8 }}>
              {MEASURE_LABEL[m]} {m === 'endurance' && rs[0]?.loadKg ? <span className="muted small">(reps at {rs[0].loadKg} kg)</span> : null}
            </h3>
            <BarChart
              categories={rs.map((r) => fmtDayMonth(r.date))}
              series={[
                { name: test.leftLabel, color: 'var(--series-1)', values: rs.map((r) => r.left) },
                { name: test.rightLabel, color: 'var(--series-2)', values: rs.map((r) => r.right) },
              ]}
              label={`${test.name} ${MEASURE_LABEL[m].toLowerCase()}`}
              height={150}
              yFormat={(v) => `${v} ${unit}`}
            />
            <div className="table-wrap" style={{ marginTop: 8 }}>
              <table className="data">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th className="r">{test.leftLabel}</th>
                    <th className="r">{test.rightLabel}</th>
                    <th className="r">{test.symmetryMeaningful ? 'Symmetry' : 'Ratio'}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {sym.map(({ r, s }) => (
                    <tr key={r.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{fmtDayMonth(r.date)}</td>
                      <td className="r">{r.left ?? '–'}</td>
                      <td className="r">{r.right ?? '–'}</td>
                      <td className="r">{s.value === null ? <span className="faint">Not calculated</span> : <strong>{fmtPct(s.value)}</strong>}</td>
                      <td className="r">
                        <button className="btn ghost small" style={{ minHeight: 30 }} onClick={() => onEdit(r)} aria-label={`Edit ${test.name} result from ${fmtDate(r.date)}`}>
                          <Icon name="edit" width={14} height={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {test.symmetryMeaningful && sym.filter((x) => x.s.value !== null).length >= 2 && (
              <div style={{ marginTop: 12 }}>
                <LineChart
                  series={[{ name: 'Symmetry', color: 'var(--series-3)', points: sym.filter((x) => x.s.value !== null).map((x) => ({ x: x.r.date, y: Math.round(x.s.value! * 10) / 10 })) }]}
                  label={`${test.name} ${MEASURE_LABEL[m].toLowerCase()} symmetry over time`}
                  unit="%"
                  height={140}
                />
              </div>
            )}
            {rs.some((r) => r.notes) && (
              <ul className="plain xsmall">
                {rs
                  .filter((r) => r.notes)
                  .map((r) => (
                    <li key={r.id}>
                      {fmtDayMonth(r.date)}: {r.notes}
                    </li>
                  ))}
              </ul>
            )}
          </div>
        );
      })}
    </section>
  );
}

function ResultSheet({ initial, onClose, onDelete }: { initial: AssessmentResult | null; onClose: () => void; onDelete: (id: string) => void }) {
  const { state, update } = useStore();
  const confirm = useConfirm();
  const toast = useToast();
  const [r, setR] = useState<AssessmentResult>(() => initial ?? { id: uid('as'), date: todayISO(), testId: state.assessmentTests[0]?.id ?? '', measure: 'max', left: null, right: null, loadKg: null });
  const test = state.assessmentTests.find((t) => t.id === r.testId);
  const sym = resultSymmetry(r, test, state.settings.involvedSide);
  return (
    <Sheet
      open
      onClose={onClose}
      title={initial ? 'Edit result' : 'Add clinical result'}
      footer={
        <>
          {initial && (
            <button
              className="btn danger"
              onClick={async () => {
                if (await confirm({ title: 'Delete this result?', confirmLabel: 'Delete result', danger: true })) onDelete(r.id);
              }}
            >
              Delete
            </button>
          )}
          <button
            className="btn primary"
            disabled={!r.testId || (r.left === null && r.right === null)}
            onClick={() => {
              update((d) => {
                const i = d.assessments.findIndex((a) => a.id === r.id);
                if (i >= 0) d.assessments[i] = r;
                else d.assessments.push(r);
              });
              toast('Result saved');
              onClose();
            }}
          >
            Save result
          </button>
        </>
      }
    >
      <div className="stack">
        <label className="field">
          <span>Test</span>
          <select className="input" value={r.testId} onChange={(e) => setR({ ...r, testId: e.target.value })}>
            {state.assessmentTests.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <TextField label="Date" type="date" value={r.date} onChange={(v) => setR({ ...r, date: v })} />
        <div>
          <span className="field-label">Measure</span>
          <Chips
            label="Measure"
            allowClear={false}
            options={[
              { value: 'max', label: 'Maximum (kg)' },
              { value: 'endurance', label: 'Endurance (reps)' },
            ]}
            value={r.measure}
            onChange={(v) => v && setR({ ...r, measure: v })}
          />
        </div>
        {r.measure === 'endurance' && <NumberField label="Load used" suffix="kg" value={r.loadKg} onChange={(v) => setR({ ...r, loadKg: v })} />}
        <div className="grid-2">
          <NumberField label={test?.leftLabel ?? 'Left'} suffix={measureUnit({ measure: r.measure })} value={r.left} onChange={(v) => setR({ ...r, left: v })} />
          <NumberField label={test?.rightLabel ?? 'Right'} suffix={measureUnit({ measure: r.measure })} value={r.right} onChange={(v) => setR({ ...r, right: v })} />
        </div>
        <p className="small muted">{sym.value !== null ? `Symmetry: ${fmtPct(sym.value)}` : sym.reason}</p>
        <TextField label="Notes (e.g. tested by, set-up)" value={r.notes ?? ''} onChange={(v) => setR({ ...r, notes: v })} multiline />
      </div>
    </Sheet>
  );
}

function TestSheet({ onClose }: { onClose: () => void }) {
  const { update } = useStore();
  const [t, setT] = useState<AssessmentTest>({ id: uid('test-'), name: '', leftLabel: 'Left', rightLabel: 'Right', symmetryMeaningful: true });
  return (
    <Sheet
      open
      onClose={onClose}
      title="Add test type"
      footer={
        <button
          className="btn primary"
          disabled={!t.name.trim()}
          onClick={() => {
            update((d) => d.assessmentTests.push({ ...t, name: t.name.trim() }));
            onClose();
          }}
        >
          Add test
        </button>
      }
    >
      <div className="stack">
        <TextField label="Test name" value={t.name} onChange={(v) => setT({ ...t, name: v })} placeholder="e.g. Isokinetic quadriceps" />
        <div className="grid-2">
          <TextField label="Left label" value={t.leftLabel} onChange={(v) => setT({ ...t, leftLabel: v })} />
          <TextField label="Right label" value={t.rightLabel} onChange={(v) => setT({ ...t, rightLabel: v })} />
        </div>
        <div>
          <span className="field-label">Is a left/right ratio meaningful for this test?</span>
          <Chips
            label="Symmetry meaningful"
            allowClear={false}
            options={[
              { value: 'yes', label: 'Yes, isolated single-leg test' },
              { value: 'no', label: 'No' },
            ]}
            value={t.symmetryMeaningful ? 'yes' : 'no'}
            onChange={(v) => setT({ ...t, symmetryMeaningful: v === 'yes', caveat: v === 'no' ? 'A left/right ratio is not calculated for this test.' : undefined })}
          />
        </div>
      </div>
    </Sheet>
  );
}
