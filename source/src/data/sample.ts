import type { AppState, CheckIn, FoodEntry, SessionLog, SnackLogEntry } from '../types';
import { addDays } from '../lib/dates';
import { buildEntry } from '../lib/session';
import { uid } from '../lib/util';

/**
 * Optional sample history so the charts can be explored before real data exists.
 * Every record is tagged `demo: true` and can be removed in one step.
 * Sample sessions are dated in the fortnight BEFORE the programme start date.
 */

const START_WEIGHTS: Record<string, number | [number, number]> = {
  'db-split-squat': [20, 24],
  'ham-curl-1leg': [25, 35],
  'seated-calf': [30, 30],
  'db-rdl': 24,
  'sl-leg-press': [70, 75],
  'standing-calf': 60,
  'incline-db-press': 26,
  'cs-db-row': 26,
  'machine-chest-press': 50,
  'lat-pulldown': 57.5,
  'db-lateral-raise': 9,
  'reverse-pec-deck': 30,
  'db-curl': 12,
  'cable-tri-ext': 17.5,
  'rope-pushdown': 25,
  'cable-crunch': 37.5,
  'machine-crunch': 40,
  'step-up-driver': 8,
};

function rand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

export function sampleData(state: AppState) {
  const r = rand(42);
  const start = state.settings.programmeStart;
  const logs: SessionLog[] = [];
  for (let w = 0; w < 2; w++) {
    for (const t of state.templates) {
      if (t.kind === 'rest') continue;
      const date = addDays(start, -14 + w * 7 + (t.weekday - 1));
      const started = new Date(`${date}T${t.kind === 'gym' ? '18:05' : '07:30'}:00`);
      const duration = t.kind === 'gym' ? 58 + Math.round(r() * 12) : 20 + Math.round(r() * 10);
      const entries = t.items
        .filter((i) => i.role !== 'proposed')
        .map((i) => buildEntry(state, i, w + 1))
        .filter((e): e is NonNullable<typeof e> => !!e);
      for (const e of entries) {
        const ex = state.exercises[e.exerciseId];
        const base = START_WEIGHTS[e.exerciseId];
        const p = e.prescription;
        if (e.optional && r() > 0.5) {
          e.sets = [];
          e.skipped = true;
          continue;
        }
        e.sets = e.sets.slice(0, p.sets * (e.sideList?.length ?? 1));
        e.sets.forEach((s, i) => {
          if (e.tracking === 'weight-reps') {
            const b = Array.isArray(base) ? (s.side === 'R' ? base[1] : base[0]) : (base ?? 10);
            s.weight = p.fixedLoadKg ?? (ex?.progression === 'double' ? b + w * (ex.increment || 0) : b);
          }
          const span = p.repMax - p.repMin;
          s.reps = span === 0 ? p.repMax : Math.min(p.repMax, p.repMin + Math.round(span * (0.45 + 0.5 * r())) - (i > 1 && r() > 0.6 ? 1 : 0));
          s.rir = e.domain === 'gym' && e.tracking === 'weight-reps' ? (p.rirMin ?? 1) + Math.round(r()) : null;
          s.done = true;
        });
      }
      logs.push({
        id: uid('log'),
        date,
        templateId: t.id,
        templateName: t.name,
        kind: t.kind,
        status: 'completed',
        startedAt: started.toISOString(),
        finishedAt: new Date(started.getTime() + duration * 60_000).toISOString(),
        durationMin: duration,
        difficulty: t.kind === 'gym' ? 6 + Math.round(r() * 2) : 4 + Math.round(r() * 2),
        note: '',
        entries,
        symptoms: t.kind === 'physio' ? { kneePain: Math.round(r() * 2) } : {},
        demo: true,
      });
    }
  }

  const checkins: CheckIn[] = [];
  for (let d = 0; d < 14; d++) {
    const date = addDays(start, -14 + d);
    checkins.push({
      date,
      weightKg: Math.round(((state.profile.startWeightKg ?? 85) + 0.3 - d * 0.04 + (r() - 0.5) * 0.8) * 10) / 10,
      sleepH: Math.round((6.5 + r() * 1.5) * 4) / 4,
      kneePain: Math.round(r() * 2),
      kneeSwelling: 'none',
      givingWay: 0,
      shoulder: Math.round(r() * 2),
      energy: 3 + Math.round(r() * 1.4),
      ...(d % 7 === 0 ? { waistCm: 101 - d * 0.1, armLCm: 39.5, armRCm: 40 } : {}),
      demo: true,
    });
  }

  const foods: FoodEntry[] = [];
  const snacks: SnackLogEntry[] = [];
  for (let d = 1; d <= 5; d++) {
    const date = addDays(start, -d);
    const picks = ['meal-porridge', d % 2 ? 'meal-chicken-potatoes' : 'meal-chicken-rice', 'meal-microwave', 'snack-skyr', 'snack-fruit', d % 3 === 0 ? 'snack-treat' : 'snack-nuts'];
    const times = ['07:15', '12:45', '19:00', '15:30', '10:30', '21:00'];
    picks.forEach((id, i) => {
      const m = state.nutrition.templates.find((x) => x.id === id);
      if (!m) return;
      foods.push({ id: uid('f'), date, time: times[i], meal: m.meal, name: m.name, kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat, fibre: m.fibre, fv: m.fv, demo: true });
    });
    snacks.push({ id: uid('sn'), date, time: '15:30', food: 'Skyr', hunger: 6, trigger: 'hunger', demo: true });
    if (d % 2 === 0) snacks.push({ id: uid('sn'), date, time: '21:00', food: 'Mixed nuts', hunger: 3, trigger: 'habit', demo: true });
  }
  return { logs, checkins, foods, snacks };
}

export function addSampleData(state: AppState) {
  removeSampleData(state);
  const { logs, checkins, foods, snacks } = sampleData(state);
  state.logs.push(...logs);
  for (const c of checkins) if (!state.checkins[c.date]) state.checkins[c.date] = c;
  state.nutrition.entries.push(...foods);
  state.nutrition.snacks.push(...snacks);
  state.demoLoaded = true;
}

export function removeSampleData(state: AppState) {
  state.logs = state.logs.filter((l) => !l.demo);
  for (const [k, c] of Object.entries(state.checkins)) if (c.demo) delete state.checkins[k];
  state.nutrition.entries = state.nutrition.entries.filter((f) => !f.demo);
  state.nutrition.snacks = state.nutrition.snacks.filter((s) => !s.demo);
  state.demoLoaded = false;
}
