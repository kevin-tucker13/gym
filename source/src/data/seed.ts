import type {
  AppState,
  Approval,
  AssessmentResult,
  AssessmentTest,
  ExerciseDef,
  MealTemplate,
  PhaseOverride,
  Prescription,
  ProgrammeMeta,
  SessionItem,
  SessionTemplate,
} from '../types';

export const SCHEMA_VERSION = 3;

/* ------------------------------------------------------------------ */
/* Programme: 30 November 2026 – 6 January 2027                        */
/* ------------------------------------------------------------------ */

export const PROGRAMME_START = '2026-11-30';
export const PROGRAMME_END = '2027-01-06';

export const PROGRAMME: ProgrammeMeta = {
  id: 'programme-2026-11',
  name: 'Strength, muscle growth & rehabilitation',
  dates: '30 November 2026 – 6 January 2027',
  priorities:
    'Exceptional leg strength, muscular legs, broad shoulders, a thick V-shaped back, a developed chest, bigger arms and visible abs, alongside effective rehabilitation.',
  phases: [
    { week: 1, label: 'Week 1', focus: 'Establish starting weights', note: 'Weeks 1–2: two working sets on heavy split squats, leg press and Romanian deadlifts, about 3 RIR on lower-body work.' },
    {
      week: 2,
      label: 'Week 2',
      focus: 'Build training tolerance',
      note: 'Weeks 1–2: two working sets on heavy split squats, leg press and Romanian deadlifts, about 3 RIR on lower-body work. The new split starts on Friday 11 December.',
    },
    {
      week: 3,
      label: 'Week 3',
      focus: 'Progress towards full volume',
      note: 'Weeks 3–5: build to three sets where recovery permits. First full week of the split: stop about 2 reps short on upper-body sets.',
    },
    { week: 4, label: 'Week 4', focus: 'Increase strength and repetitions', note: 'Gym closed over Christmas? Move or skip sessions rather than cramming them together.' },
    { week: 5, label: 'Week 5', focus: 'Continue progressive overload', note: 'Gym closed over New Year? Move or skip sessions rather than cramming them together.' },
    {
      week: 6,
      label: 'Review',
      focus: 'Assess strength and rehabilitation progress',
      note: 'Review week, 4–6 January. Keep loads steady, and reduce lower-body fatigue before 6 January if you have a physiotherapy assessment.',
      holdLoads: true,
    },
  ],
  rules: [
    'Every gym day starts with legs while you are fresh: quads on Monday, hamstrings and glutes on Wednesday, single-leg work on Friday. The leg exercises, sets and rests are the same as before the split.',
    'Left seated calf raises (soleus) every gym day, and left hamstring endurance curls on Wednesday and Friday.',
    'Each upper-body muscle has one focus day and is still trained at least twice a week, mostly through supersets with the opposite muscle.',
    'Weeks 1–2: only two working sets of heavy split squats, leg presses and Romanian deadlifts. Keep about 3 reps in reserve on lower-body exercises.',
    'Weeks 3–5: progress to three sets where recovery permits.',
    'First week of the split (to 20 December): stop about 2 reps short on upper-body sets. Muscles get sorer than usual the first time they do more sets in one session.',
    'Weeks 4–5: add the optional fourth set on the first chest, back and shoulder exercise if you recovered well from the last session.',
    'Progressive overload: increase the weight once all sets reach the top of the rep range at the prescribed RIR.',
    'Warm up for 7–10 minutes before each gym session.',
    'Aim for 60–70 minutes. If time runs short, drop the sets marked trim first.',
    'Leg extensions and overhead pressing are deliberately not in this plan. Ask your physiotherapist before adding them.',
    'Christmas and New Year: move or skip sessions if the gym is closed rather than cramming workouts together.',
    'Reduce gym leg work if it compromises physiotherapy. Stop aggravating exercises and seek clinical advice if giving way, locking or new swelling occurs.',
    'Reduce lower-body fatigue before 6 January if you have a physiotherapy assessment.',
  ],
  volumeTargets: [
    { muscle: 'quads', left: 6, right: 6 },
    { muscle: 'hamstrings', left: 9, right: 5 },
    { muscle: 'glutes', sets: 9 },
    { muscle: 'calves', left: 9, right: 3 },
    { muscle: 'chest', sets: 9, setsMax: 10 },
    { muscle: 'back', sets: 9, setsMax: 10 },
    { muscle: 'side-delts', sets: 9, setsMax: 10 },
    { muscle: 'rear-delts', sets: 3 },
    { muscle: 'biceps', sets: 6 },
    { muscle: 'triceps', sets: 5 },
    { muscle: 'abs', sets: 6 },
  ],
  volumeNote:
    'Planned weekly sets for the gym split in weeks 3–5, excluding physiotherapy. The higher figure includes the optional fourth sets in weeks 4–5. Legs are counted per leg. Arms also get indirect work from presses and rows, and glute sets overlap with leg compounds.',
  runningStages: [30, 60, 90, 120, 150, 180, 210, 240],
  runningIntervals: 3,
  runningRecoverySeconds: 30,
};

/* ------------------------------------------------------------------ */
/* Exercises                                                           */
/* ------------------------------------------------------------------ */

const DB_NOTE = 'Log the weight of one dumbbell.';

function ex(e: Omit<ExerciseDef, 'setupNotes' | 'secondary'> & Partial<Pick<ExerciseDef, 'setupNotes' | 'secondary'>>): ExerciseDef {
  return { setupNotes: '', secondary: [], startWeightKg: null, ...e };
}

export const SEED_EXERCISES: ExerciseDef[] = [
  // ---- Legs ----
  ex({
    id: 'db-split-squat',
    name: 'Heavy DB split squat',
    domain: 'gym',
    primary: ['quads', 'glutes'],
    tracking: 'weight-reps',
    sides: 'lr',
    increment: 2,
    progression: 'double',
    cues: ['Long stance, torso tall, dumbbells at your sides.', 'Lower under control until the back knee is just above the floor.', 'Drive through the whole front foot; knee tracks over the toes.', 'Log each leg separately (the front leg is the working leg).', DB_NOTE],
  }),
  ex({
    id: 'ham-curl-1leg',
    name: 'Single-leg seated hamstring curl',
    domain: 'gym',
    primary: ['hamstrings'],
    tracking: 'weight-reps',
    sides: 'lr',
    increment: 2.5,
    progression: 'double',
    cues: ['Line the machine pivot up with the knee.', 'Curl smoothly and lower under control.', 'Log left and right separately.'],
  }),
  ex({
    id: 'seated-calf',
    name: 'Seated calf raise',
    domain: 'gym',
    primary: ['calves'],
    tracking: 'weight-reps',
    sides: 'lr',
    increment: 2.5,
    progression: 'double',
    cues: [
      'Pad snug on the lower thigh, balls of the foot on the edge.',
      'Full stretch at the bottom with a short pause.',
      'Rise as high as you can, then lower slowly.',
      'With the knee bent, this mainly works the soleus.',
    ],
  }),
  ex({
    id: 'db-rdl',
    name: 'Bilateral DB Romanian deadlift',
    domain: 'gym',
    primary: ['hamstrings', 'glutes'],
    secondary: ['back'],
    tracking: 'weight-reps',
    sides: 'none',
    increment: 2,
    progression: 'double',
    cues: ['Soft knees, hinge from the hips.', 'Dumbbells stay close to the thighs.', 'Lower until you feel a strong hamstring stretch with a neutral back.', DB_NOTE],
  }),
  ex({
    id: 'sl-leg-press',
    name: 'Single-leg leg press',
    domain: 'gym',
    primary: ['quads', 'glutes'],
    tracking: 'weight-reps',
    sides: 'lr',
    increment: 5,
    progression: 'double',
    cues: ['Foot in the middle of the platform, hips flat on the seat.', 'Lower under control without the hips rolling up.', 'Knee tracks in line with the toes.', 'Log each leg separately.'],
  }),
  ex({
    id: 'standing-calf',
    name: 'Standing calf raise',
    domain: 'gym',
    primary: ['calves'],
    tracking: 'weight-reps',
    sides: 'none',
    increment: 2.5,
    progression: 'double',
    cues: ['Balls of both feet on the edge, knees straight but not locked.', 'Full stretch at the bottom, then rise as high as you can.', 'Control the lowering.'],
  }),
  // ---- Upper body ----
  ex({
    id: 'incline-db-press',
    name: 'Incline DB press',
    domain: 'gym',
    primary: ['chest'],
    secondary: ['shoulders', 'triceps'],
    tracking: 'weight-reps',
    sides: 'none',
    increment: 2,
    progression: 'double',
    cues: ['Bench at a low incline (about 30°).', 'Lower the dumbbells to the upper chest under control.', 'Stop the set if shoulder symptoms change.', DB_NOTE],
  }),
  ex({
    id: 'cs-db-row',
    name: 'Chest-supported row',
    domain: 'gym',
    primary: ['back'],
    secondary: ['biceps', 'rear-delts'],
    tracking: 'weight-reps',
    sides: 'none',
    increment: 2,
    progression: 'double',
    cues: ['Chest on the pad or an incline bench, neck neutral.', 'Drive the elbows back towards the hips.', 'Pause briefly at the top, lower under control.'],
  }),
  ex({
    id: 'machine-chest-press',
    name: 'Machine chest press',
    domain: 'gym',
    primary: ['chest'],
    secondary: ['shoulders', 'triceps'],
    tracking: 'weight-reps',
    sides: 'none',
    increment: 2.5,
    progression: 'double',
    cues: ['Handles level with the mid-chest.', 'Shoulder blades back against the pad.', 'Press smoothly and control the return.'],
  }),
  ex({
    id: 'pec-deck-fly',
    name: 'Pec deck fly',
    domain: 'gym',
    primary: ['chest'],
    tracking: 'weight-reps',
    sides: 'none',
    increment: 2.5,
    progression: 'double',
    cues: ['Seat height so the handles are level with the mid-chest.', 'Soft elbows; bring the handles together in a wide arc.', 'Control the stretch on the way back.', 'Stop the set if shoulder symptoms change.'],
  }),
  ex({
    id: 'seated-cable-row',
    name: 'Seated cable row',
    domain: 'gym',
    primary: ['back'],
    secondary: ['biceps', 'rear-delts'],
    tracking: 'weight-reps',
    sides: 'none',
    increment: 2.5,
    progression: 'double',
    cues: ['Neutral-grip handle, chest tall, knees slightly bent.', 'Pull the handle to the lower ribs, elbows close to your sides.', 'Let the shoulder blades move forward on the return for a full stretch.'],
  }),
  ex({
    id: 'lat-pulldown',
    name: 'Neutral-grip lat pulldown',
    domain: 'gym',
    primary: ['back'],
    secondary: ['biceps'],
    tracking: 'weight-reps',
    sides: 'none',
    increment: 2.5,
    progression: 'double',
    cues: ['Thighs secured under the pad, palms facing each other.', 'Pull to the upper chest, elbows down and back.', 'Control the handle up to a full stretch.'],
  }),
  ex({
    id: 'db-lateral-raise',
    name: 'DB lateral raise',
    domain: 'gym',
    primary: ['side-delts'],
    tracking: 'weight-reps',
    sides: 'none',
    increment: 1,
    progression: 'double',
    cues: ['Slight forward lean, soft elbows.', 'Raise to about shoulder height.', 'Stop the set if shoulder symptoms change.', DB_NOTE],
  }),
  ex({
    id: 'cable-lateral-raise',
    name: 'Single-arm cable lateral raise',
    domain: 'gym',
    primary: ['side-delts'],
    tracking: 'weight-reps',
    sides: 'none',
    increment: 1.25,
    progression: 'double',
    cues: ['Stand side-on to a low pulley, handle in the far hand.', 'Raise out to the side to about shoulder height with a slight forward lean.', 'Do both arms; log the sets for one arm.', 'Stop the set if shoulder symptoms change.'],
  }),
  ex({
    id: 'reverse-pec-deck',
    name: 'Reverse pec deck',
    domain: 'gym',
    primary: ['rear-delts'],
    tracking: 'weight-reps',
    sides: 'none',
    increment: 2.5,
    progression: 'double',
    cues: ['Chest against the pad, handles at shoulder height.', 'Sweep the arms out and back with soft elbows.', 'Pause, then return slowly.'],
  }),
  ex({
    id: 'db-curl',
    name: 'DB biceps curl',
    domain: 'gym',
    primary: ['biceps'],
    tracking: 'weight-reps',
    sides: 'none',
    increment: 2,
    progression: 'double',
    cues: ['Elbows stay by your sides.', 'Full extension at the bottom without swinging.', DB_NOTE],
  }),
  ex({
    id: 'hammer-curl',
    name: 'DB hammer curl',
    domain: 'gym',
    primary: ['biceps'],
    tracking: 'weight-reps',
    sides: 'none',
    increment: 2,
    progression: 'double',
    cues: ['Palms facing each other, elbows by your sides.', 'Curl without swinging and lower under control.', DB_NOTE],
  }),
  ex({
    id: 'cable-tri-ext',
    name: 'Overhead cable triceps extension',
    domain: 'gym',
    primary: ['triceps'],
    tracking: 'weight-reps',
    sides: 'none',
    increment: 2.5,
    progression: 'double',
    cues: ['Face away from the cable, rope behind your head.', 'Keep the upper arms still and extend fully.', 'Control the stretch on the way back.'],
  }),
  ex({
    id: 'rope-pushdown',
    name: 'Cable triceps pushdown',
    domain: 'gym',
    primary: ['triceps'],
    tracking: 'weight-reps',
    sides: 'none',
    increment: 2.5,
    progression: 'double',
    cues: ['Elbows pinned to your sides.', 'Extend fully at the bottom.', 'Control the return.'],
  }),
  ex({
    id: 'cable-crunch',
    name: 'Cable crunch',
    domain: 'gym',
    primary: ['abs'],
    tracking: 'weight-reps',
    sides: 'none',
    increment: 2.5,
    progression: 'double',
    cues: ['Kneel with the rope beside your head.', 'Curl the ribs towards the pelvis, hips stay still.', 'Exhale as you crunch.'],
  }),
  ex({
    id: 'machine-crunch',
    name: 'Machine abdominal crunch',
    domain: 'gym',
    primary: ['abs'],
    tracking: 'weight-reps',
    sides: 'none',
    increment: 2.5,
    progression: 'double',
    cues: ['Set the seat so the pads sit on the upper chest.', 'Curl the ribs down towards the pelvis.', 'Return slowly without letting the stack rest.'],
  }),
  // ---- Physiotherapy ----
  ex({
    id: 'step-up-driver',
    name: 'Weighted step-up driver',
    domain: 'knee',
    primary: ['quads', 'glutes'],
    tracking: 'weight-reps',
    sides: 'none',
    increment: 0,
    progression: 'clinician',
    cues: ['Dumbbells in hand, band above the knees.', 'Third stair.', 'Explosive upward drive, slow controlled descent.', 'Confirm the working leg with your physiotherapist.'],
  }),
  ex({
    id: 'banded-split-squat',
    name: 'Banded split squat',
    domain: 'knee',
    primary: ['quads', 'glutes'],
    tracking: 'reps',
    sides: 'lr',
    increment: 0,
    progression: 'clinician',
    cues: ['Left leg working.', 'Alternate four slow and four explosive reps in each set.'],
  }),
  ex({
    id: 'run-intervals',
    name: 'Running intervals',
    domain: 'running',
    primary: [],
    tracking: 'seconds',
    sides: 'none',
    increment: 0,
    progression: 'clinician',
    cues: [
      'Run for the current prescribed duration, then walk for 30 seconds between intervals.',
      'Running stays at once a week.',
      'Move to the next stage only when it is tolerated and your physiotherapist permits it.',
    ],
  }),
];

/* ------------------------------------------------------------------ */
/* Session templates                                                   */
/* ------------------------------------------------------------------ */

const rx = (sets: number, repMin: number, repMax: number, rest?: number, rir?: [number, number], extra: Partial<Prescription> = {}): Prescription => ({
  sets,
  repMin,
  repMax,
  ...(rest !== undefined ? { restMin: rest, restMax: rest } : {}),
  ...(rir ? { rirMin: rir[0], rirMax: rir[1] } : {}),
  ...extra,
});

/** Weeks 1–2: two working sets, about 3 RIR. Weeks 3–5: build to three where recovery permits. */
const HEAVY: PhaseOverride[] = [
  { weeks: [1, 2], prescription: { sets: 2, rirMin: 3, rirMax: 3 }, note: 'Weeks 1–2: two working sets at about 3 RIR.' },
  { weeks: [3, 4, 5], prescription: {}, note: 'Weeks 3–5: build to three sets where recovery permits.' },
];
/** Weeks 1–2: about 3 RIR on lower-body work. */
const LOWER_RIR: PhaseOverride[] = [{ weeks: [1, 2], prescription: { rirMin: 3, rirMax: 3 }, note: 'Weeks 1–2: about 3 RIR on lower-body work.' }];

/** Upper-body work until the end of week 3 (the split's first full week): about 2 RIR to limit soreness from the higher per-session volume. */
const NEW_SPLIT: PhaseOverride[] = [{ weeks: [1, 2, 3], prescription: { rirMin: 2, rirMax: 2 }, note: 'Until 20 December: stop about 2 reps short while you get used to the split.' }];
/** First exercise of each focus block: three sets to week 3 and in the review week, an optional fourth set in weeks 4–5. */
const FOCUS: PhaseOverride[] = [
  { weeks: [1, 2, 3], prescription: { setsMax: 3, rirMin: 2, rirMax: 2 }, note: 'Until 20 December: three sets, stopping about 2 reps short.' },
  { weeks: [4, 5], prescription: {}, note: 'Weeks 4–5: add the fourth set if you recovered well from the last session.' },
  { weeks: [6], prescription: { setsMax: 3 }, note: 'Review week: three sets.' },
];

type ItemOpts = Partial<Omit<SessionItem, 'id' | 'exerciseId' | 'prescription'>>;
const gym = (id: string, exerciseId: string, prescription: Prescription, o: ItemOpts = {}): SessionItem => ({
  id,
  exerciseId,
  role: 'programme',
  section: 'main',
  prescription,
  ...o,
});
const physio = (tid: string): SessionItem[] => [
  { id: `${tid}-step-up`, exerciseId: 'step-up-driver', role: 'prescribed', section: 'knee', prescription: rx(3, 8, 8) },
  {
    id: `${tid}-banded-split`,
    exerciseId: 'banded-split-squat',
    label: 'Left banded split squat',
    sidesOnly: 'L',
    role: 'prescribed',
    section: 'knee',
    prescription: rx(3, 8, 8, undefined, undefined, { note: 'Alternate 4 slow and 4 explosive reps in each set' }),
  },
];

const LEFT_CURL = 'Left seated hamstring curl';
const LEFT_CALF = 'Left seated calf raise';

export const SEED_TEMPLATES: SessionTemplate[] = [
  {
    id: 'gym-a',
    name: 'Gym A',
    focus: 'Legs (quads) + chest',
    description: 'Heavy split squats, hamstring curls and left soleus first, then chest, with rows, lateral raises and abs.',
    kind: 'gym',
    weekday: 1,
    items: [
      gym('gym-a-split-squat', 'db-split-squat', rx(3, 5, 8, 180, [2, 3], { perSide: 'leg' }), { phases: HEAVY }),
      gym('gym-a-ham-curl', 'ham-curl-1leg', rx(2, 6, 10, 120, [2, 2], { perSide: 'leg' }), { phases: LOWER_RIR }),
      gym('gym-a-calf', 'seated-calf', rx(2, 6, 10, 120, [2, 2]), { label: LEFT_CALF, sidesOnly: 'L', phases: LOWER_RIR }),
      gym('gym-a-incline', 'incline-db-press', rx(3, 8, 12, undefined, [1, 2], { setsMax: 4 }), { superset: 'A1', phases: FOCUS }),
      gym('gym-a-row', 'cs-db-row', rx(3, 8, 12, 90, [1, 2]), { superset: 'A2', phases: NEW_SPLIT }),
      gym('gym-a-pec-fly', 'pec-deck-fly', rx(3, 12, 15, undefined, [1, 2]), { superset: 'B1', phases: NEW_SPLIT }),
      gym('gym-a-lateral', 'db-lateral-raise', rx(3, 12, 20, 60, [1, 2]), { superset: 'B2', phases: NEW_SPLIT }),
      gym('gym-a-crunch', 'cable-crunch', rx(3, 10, 15, 60, [1, 2]), { phases: NEW_SPLIT }),
    ],
  },
  {
    id: 'physio-tue',
    name: 'Physiotherapy',
    focus: 'Step-up drivers and banded split squats',
    note: 'No running today.',
    kind: 'physio',
    weekday: 2,
    items: physio('physio-tue'),
  },
  {
    id: 'gym-b',
    name: 'Gym B',
    focus: 'Legs (hamstrings & glutes) + back',
    description: 'Romanian deadlifts, left hamstring and soleus endurance first, then back, with chest press, rear delts and biceps.',
    kind: 'gym',
    weekday: 3,
    items: [
      gym('gym-b-rdl', 'db-rdl', rx(3, 6, 10, 180, [2, 3]), { phases: HEAVY }),
      gym('gym-b-ham-curl', 'ham-curl-1leg', rx(2, 18, 25, 90, [3, 3]), { label: LEFT_CURL, sidesOnly: 'L' }),
      gym('gym-b-calf', 'seated-calf', rx(2, 20, 30, 90, [3, 3]), { label: LEFT_CALF, sidesOnly: 'L' }),
      gym('gym-b-pulldown', 'lat-pulldown', rx(3, 8, 12, undefined, [1, 2], { setsMax: 4 }), { superset: 'A1', phases: FOCUS }),
      gym('gym-b-chest-press', 'machine-chest-press', rx(3, 8, 12, 90, [1, 2]), { superset: 'A2', phases: NEW_SPLIT }),
      gym('gym-b-cable-row', 'seated-cable-row', rx(3, 10, 15, 90, [1, 2]), { phases: NEW_SPLIT }),
      gym('gym-b-rear-delt', 'reverse-pec-deck', rx(3, 12, 20, undefined, [1, 2]), { superset: 'B1', phases: NEW_SPLIT }),
      gym('gym-b-curl', 'db-curl', rx(3, 10, 15, 75, [1, 2]), { superset: 'B2', phases: NEW_SPLIT }),
    ],
  },
  {
    id: 'physio-thu',
    name: 'Physiotherapy',
    focus: 'Step-up drivers and banded split squats',
    note: 'No running today.',
    kind: 'physio',
    weekday: 4,
    items: physio('physio-thu'),
  },
  {
    id: 'gym-c',
    name: 'Gym C',
    focus: 'Legs (single-leg) + shoulders & arms',
    description: 'Single-leg leg press, left hamstring endurance and both calf raises first, then shoulders, arms and abs.',
    kind: 'gym',
    weekday: 5,
    items: [
      gym('gym-c-leg-press', 'sl-leg-press', rx(3, 5, 8, 180, [2, 3], { perSide: 'leg' }), { phases: HEAVY }),
      gym('gym-c-ham-curl', 'ham-curl-1leg', rx(2, 18, 25, 90, [3, 3]), { label: LEFT_CURL, sidesOnly: 'L' }),
      gym('gym-c-calf', 'standing-calf', rx(3, 8, 12, 90, [2, 2]), { phases: LOWER_RIR }),
      gym('gym-c-seated-calf', 'seated-calf', rx(2, 12, 20, 90, [2, 3]), { label: LEFT_CALF, sidesOnly: 'L', phases: LOWER_RIR }),
      gym('gym-c-lateral', 'db-lateral-raise', rx(3, 12, 20, undefined, [1, 2], { setsMax: 4 }), { superset: 'A1', phases: FOCUS }),
      gym('gym-c-crunch', 'machine-crunch', rx(3, 10, 15, 75, [1, 2]), { superset: 'A2', phases: NEW_SPLIT }),
      gym('gym-c-cable-lateral', 'cable-lateral-raise', rx(3, 12, 20, 60, [1, 2], { perSide: 'arm' }), { phases: NEW_SPLIT }),
      gym('gym-c-hammer-curl', 'hammer-curl', rx(3, 10, 15, undefined, [1, 2]), { superset: 'B1', phases: NEW_SPLIT }),
      gym('gym-c-tri-ext', 'cable-tri-ext', rx(3, 10, 15, 75, [1, 2]), { superset: 'B2', phases: NEW_SPLIT }),
      gym('gym-c-pushdown', 'rope-pushdown', rx(2, 10, 15, 60, [1, 2]), { trimFirst: true, phases: NEW_SPLIT }),
    ],
  },
  {
    id: 'rest',
    name: 'Recovery',
    focus: 'Rest, comfortable walking and normal daily activity',
    kind: 'rest',
    weekday: 6,
    items: [],
  },
  {
    id: 'run-physio',
    name: 'Running & physiotherapy',
    focus: 'Running intervals, step-up drivers and banded split squats',
    kind: 'physio',
    weekday: 7,
    items: [
      {
        id: 'run-physio-run',
        exerciseId: 'run-intervals',
        role: 'prescribed',
        section: 'running',
        runningStage: true,
        prescription: rx(3, 30, 30, 30, undefined, { note: 'Walk for 30 seconds between intervals' }),
      },
      ...physio('run-physio'),
    ],
  },
];

/** No approvals are needed in the current programme; the mechanism stays for proposed additions. */
export const SEED_APPROVALS: Approval[] = [];

/* ------------------------------------------------------------------ */
/* Clinical assessments                                                */
/* ------------------------------------------------------------------ */

export const SEED_TESTS: AssessmentTest[] = [
  {
    id: 'smith-split-squat',
    name: 'Smith machine split squat',
    leftLabel: 'Left-forward',
    rightLabel: 'Right-forward',
    symmetryMeaningful: false,
    caveat: 'A bilateral movement with different stance positions, not a true isolated leg-strength test. A left/right ratio is not calculated.',
  },
  { id: 'hamstring-curl', name: 'Hamstring curl (single leg)', leftLabel: 'Left', rightLabel: 'Right', symmetryMeaningful: true },
  { id: 'single-leg-press', name: 'Single-leg press', leftLabel: 'Left', rightLabel: 'Right', symmetryMeaningful: true },
];

/**
 * Personal test results are deliberately not shipped in the public code.
 * Load them on your device by restoring your setup or backup file
 * (Settings › Your data), or add them in Progress › Clinical tests.
 */
export const SEED_ASSESSMENTS: AssessmentResult[] = [];

/* ------------------------------------------------------------------ */
/* Nutrition                                                           */
/* ------------------------------------------------------------------ */

export const SEED_MEALS: MealTemplate[] = [
  {
    id: 'meal-porridge',
    name: 'Porridge with milk, whey protein and fruit',
    meal: 'breakfast',
    kcal: 580,
    protein: 42,
    carbs: 76,
    fat: 11,
    fibre: 8,
    fv: 1,
    notes: 'Estimate: 60 g oats, 250 ml semi-skimmed milk, 30 g whey, 1 banana.',
  },
  {
    id: 'meal-chicken-potatoes',
    name: 'Chicken, vegetables and potatoes',
    meal: 'lunch',
    kcal: 560,
    protein: 62,
    carbs: 52,
    fat: 10,
    fibre: 8,
    fv: 2,
    notes: 'Estimate: 180 g cooked chicken breast, 250 g potatoes, 150 g vegetables, 1 tsp oil.',
  },
  {
    id: 'meal-chicken-rice',
    name: 'Chicken, vegetables and rice',
    meal: 'lunch',
    kcal: 600,
    protein: 62,
    carbs: 58,
    fat: 10,
    fibre: 5,
    fv: 2,
    notes: 'Estimate: 180 g cooked chicken breast, 180 g cooked rice, 150 g vegetables, 1 tsp oil.',
  },
  {
    id: 'meal-microwave',
    name: 'High-protein microwave meal with extra vegetables',
    meal: 'dinner',
    kcal: 500,
    protein: 43,
    carbs: 52,
    fat: 12,
    fibre: 9,
    fv: 2,
    notes: 'Check the packet and adjust. Add rice, potatoes or bread if you need more energy.',
  },
  { id: 'snack-skyr', name: 'Skyr (150 g)', meal: 'snack', kcal: 95, protein: 16, carbs: 6, fat: 0, fibre: 0, fv: 0 },
  { id: 'snack-greek', name: 'Greek yoghurt, 0% fat (170 g)', meal: 'snack', kcal: 100, protein: 17, carbs: 6, fat: 0, fibre: 0, fv: 0 },
  { id: 'snack-fruit', name: 'Piece of fruit', meal: 'snack', kcal: 80, protein: 1, carbs: 20, fat: 0, fibre: 3, fv: 1 },
  { id: 'snack-nuts', name: 'Mixed nuts (30 g)', meal: 'snack', kcal: 185, protein: 6, carbs: 4, fat: 16, fibre: 2, fv: 0 },
  {
    id: 'snack-treat',
    name: 'Preferred treat (measured portion)',
    meal: 'snack',
    kcal: 200,
    protein: 3,
    carbs: 25,
    fat: 10,
    fibre: 1,
    fv: 0,
    notes: 'Edit to match the treat you enjoy.',
  },
];

/* ------------------------------------------------------------------ */
/* Initial state                                                       */
/* ------------------------------------------------------------------ */

export const PROGRAMME_PROFILE = {
  mainGoal: 'Exceptional leg strength and muscular legs',
  secondaryGoal: 'Broad shoulders, a thick V-shaped back, a developed chest and bigger arms',
  physiqueGoal: 'Visible abs',
  priorityMuscles: ['quads', 'hamstrings', 'glutes', 'calves', 'side-delts', 'back', 'chest', 'biceps', 'triceps', 'abs'] as AppState['profile']['priorityMuscles'],
  gymPerWeek: 3,
  gymDuration: 'About 60–70 minutes, plus a 7–10 minute warm-up',
  physioPerWeek: 3,
};

export function programmeSettings(): Pick<AppState['settings'], 'programmeStart' | 'programmeEnd' | 'programmeWeeks' | 'runningStage'> {
  return { programmeStart: PROGRAMME_START, programmeEnd: PROGRAMME_END, programmeWeeks: 6, runningStage: 0 };
}

export function createInitialState(): AppState {
  const now = new Date().toISOString();
  return {
    schemaVersion: SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    profile: {
      name: '',
      startWeightKg: null,
      experience: 'Intermediate resistance trainer',
      ...PROGRAMME_PROFILE,
      equipment: [
        'Barbells',
        'Dumbbells',
        'Kettlebells',
        'Bench',
        'Squat rack',
        'Smith machine',
        'Cable machines',
        'Lat pulldown',
        'Leg press',
        'Hamstring curl',
        'Leg extension',
        'Pec deck',
        'Rowing machine',
        'Exercise bike',
      ],
      medicalContext: '',
    },
    settings: {
      ...programmeSettings(),
      involvedSide: 'L',
      restSound: true,
      restVibrate: true,
      restDefault: 'min',
      nutritionEnabled: true,
    },
    programme: structuredClone(PROGRAMME),
    exercises: Object.fromEntries(SEED_EXERCISES.map((e) => [e.id, structuredClone(e)])),
    templates: structuredClone(SEED_TEMPLATES),
    approvals: Object.fromEntries(SEED_APPROVALS.map((a) => [a.id, structuredClone(a)])),
    changes: [],
    schedule: {},
    logs: [],
    activeLogId: null,
    assessmentTests: structuredClone(SEED_TESTS),
    assessments: structuredClone(SEED_ASSESSMENTS),
    checkins: {},
    photos: [],
    nutrition: {
      goals: { proteinMin: 160, proteinMax: 190, kcalMin: 2600, kcalMax: 2900, fibre: 30, fv: 5 },
      templates: structuredClone(SEED_MEALS),
      entries: [],
      snacks: [],
      fvExtra: {},
    },
  };
}
