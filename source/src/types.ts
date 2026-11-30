/**
 * Core data model for Strength & Recovery.
 *
 * Design notes
 * - Programme definitions (exercises, session templates, prescriptions) are
 *   editable. Logged sessions keep a snapshot of the name and prescription
 *   that applied on the day, so history is never rewritten when the programme
 *   changes.
 * - Prescription, approval and programme changes are recorded in their own
 *   change log, separate from completed performance.
 * - Physiotherapy and running work is clinician-controlled: the app never
 *   suggests heavier loads, harder variations or a longer running stage.
 */

export type ISODate = string; // yyyy-mm-dd (local calendar date)
export type ISODateTime = string; // full ISO timestamp
export type Side = 'L' | 'R';

export type Domain = 'gym' | 'knee' | 'shoulder' | 'running';

export const MUSCLE_GROUPS = [
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'chest',
  'back',
  'shoulders',
  'side-delts',
  'rear-delts',
  'biceps',
  'triceps',
  'abs',
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

/** Muscles counted per leg in weekly volume. */
export const LEG_MUSCLES: MuscleGroup[] = ['quads', 'hamstrings', 'glutes', 'calves'];

/**
 * How a set is recorded.
 * 'seconds' stores the duration in the `reps` field (running intervals).
 */
export type Tracking = 'weight-reps' | 'reps' | 'seconds';
/** 'lr' records left and right separately (unilateral work). */
export type SideMode = 'none' | 'lr';
/** 'double' = double progression allowed (gym only). */
export type ProgressionPolicy = 'double' | 'clinician';

export interface Prescription {
  sets: number;
  /** Upper bound when the prescription is a range of sets, e.g. 1–2. */
  setsMax?: number;
  repMin: number;
  repMax: number;
  /** Reps are counted per arm / leg / side. */
  perSide?: 'arm' | 'leg' | 'side';
  /** Rest in seconds. Undefined means "rest as needed" (or straight to the superset partner). */
  restMin?: number;
  restMax?: number;
  /** Target reps in reserve. */
  rirMin?: number;
  rirMax?: number;
  /** Free-text load instruction, e.g. "8 kg held centrally". */
  load?: string;
  /** Fixed prescribed load in kg (clinician-set). */
  fixedLoadKg?: number;
  /** Sets/reps still to be confirmed with the physiotherapist. */
  tbc?: boolean;
  /** Short qualifier, e.g. "Breaks permitted". */
  note?: string;
}

export interface ExerciseDef {
  id: string;
  name: string;
  domain: Domain;
  primary: MuscleGroup[];
  secondary: MuscleGroup[];
  tracking: Tracking;
  sides: SideMode;
  /** Smallest practical load increment in kg. */
  increment: number;
  progression: ProgressionPolicy;
  /** Approval that gates progressive loading for this exercise in every session. */
  approvalId?: string;
  cues: string[];
  /** Persistent set-up notes the user keeps (seat height, pin position...). */
  setupNotes: string;
  startWeightKg?: number | null;
  /** No longer in the current programme; kept for history. */
  archived?: boolean;
}

/**
 * programme  = the user's gym programme (double progression where allowed)
 * prescribed = directly prescribed by the physiotherapist
 * proposed   = a provisional suggestion that needs physiotherapist approval
 */
export type ItemRole = 'programme' | 'prescribed' | 'proposed';
export type ItemSection = 'activation' | 'main' | 'knee' | 'proposed' | 'shoulder' | 'running';

/** A prescription change that applies only in some programme weeks (e.g. weeks 1–2). */
export interface PhaseOverride {
  weeks: number[];
  prescription: Partial<Prescription>;
  note: string;
}

export interface SessionItem {
  id: string;
  exerciseId: string;
  role: ItemRole;
  section: ItemSection;
  prescription: Prescription;
  /** Display name for this slot, e.g. "Left seated hamstring curl". */
  label?: string;
  /** Unilateral exercise done on one side only in this slot. */
  sidesOnly?: Side;
  /** Superset position, e.g. "A1", "A2". */
  superset?: string;
  /** Not required for the session to count as complete. */
  optional?: boolean;
  /** First to drop if time runs short. */
  trimFirst?: boolean;
  /** Week-specific prescription changes. */
  phases?: PhaseOverride[];
  /** Interval duration comes from the current running stage. */
  runningStage?: boolean;
  /** Approval specific to this slot (proposed additions / proposed loading). */
  approvalId?: string;
}

export type SessionKind = 'gym' | 'physio' | 'rest';

export interface SessionTemplate {
  id: string;
  name: string;
  focus: string;
  /** One-line description shown under the session name. */
  description?: string;
  /** Shown at the top of the session, e.g. "No running today." */
  note?: string;
  kind: SessionKind;
  /** 1 = Monday ... 7 = Sunday */
  weekday: number;
  items: SessionItem[];
}

export type ApprovalKind = 'gym-loading' | 'proposed-exercise' | 'proposed-loading';

export interface Approval {
  id: string;
  label: string;
  detail: string;
  kind: ApprovalKind;
  approved: boolean;
  updatedAt?: ISODateTime;
  note?: string;
}

export type ChangeKind = 'prescription' | 'approval' | 'added' | 'removed' | 'exercise' | 'session' | 'programme' | 'running';

export interface ProgrammeChange {
  id: string;
  at: ISODateTime;
  kind: ChangeKind;
  summary: string;
  before?: string;
  after?: string;
  reason?: string;
  templateId?: string;
  itemId?: string;
  exerciseId?: string;
  approvalId?: string;
}

export interface SetLog {
  id: string;
  side?: Side;
  weight: number | null;
  /** Repetitions, or seconds for 'seconds' tracking. */
  reps: number | null;
  rir: number | null;
  done: boolean;
  doneAt?: ISODateTime;
  /** Added beyond the prescribed number of sets. */
  extra?: boolean;
}

export interface EntryLog {
  id: string;
  itemId: string;
  exerciseId: string;
  /** Snapshots taken when the session was logged. */
  name: string;
  role: ItemRole;
  section: ItemSection;
  domain: Domain;
  tracking: Tracking;
  sides: SideMode;
  /** Sides logged in this slot (both, or one for single-side work). */
  sideList?: Side[];
  superset?: string;
  optional?: boolean;
  trimFirst?: boolean;
  /** Note for the week this was logged, e.g. "Weeks 1–2: two working sets". */
  phaseNote?: string;
  prescription: Prescription;
  approvalGranted: boolean;
  progressionEligible: boolean;
  sets: SetLog[];
  techniqueOk: boolean;
  note: string;
  skipped?: boolean;
}

export interface SessionSymptoms {
  shoulder?: string;
  /** New, persistent or worsening pins and needles, numbness or weakness. */
  shoulderNeuro?: boolean;
  knee?: string;
  kneePain?: number | null;
  givingWay?: boolean;
}

export type LogStatus = 'in-progress' | 'completed';

export interface SessionLog {
  id: string;
  date: ISODate;
  templateId: string;
  templateName: string;
  kind: 'gym' | 'physio';
  plannedKey?: string;
  /** Programme week the session was logged in. */
  week?: number;
  status: LogStatus;
  startedAt: ISODateTime;
  finishedAt?: ISODateTime;
  durationMin?: number;
  /** Session difficulty, 1–10 (session RPE). */
  difficulty?: number | null;
  note: string;
  entries: EntryLog[];
  symptoms: SessionSymptoms;
  demo?: boolean;
}

export type PlanStatus = 'planned' | 'completed' | 'skipped';

export interface PlanOverride {
  date?: ISODate;
  status?: PlanStatus;
  note?: string;
  logId?: string;
}

export interface PlannedSession {
  key: string;
  week: number;
  templateId: string;
  template: SessionTemplate;
  originalDate: ISODate;
  date: ISODate;
  status: PlanStatus;
  note: string;
  logId?: string;
  moved: boolean;
}

export interface AssessmentTest {
  id: string;
  name: string;
  leftLabel: string;
  rightLabel: string;
  /** False when a left/right ratio would be misleading (e.g. bilateral stance tests). */
  symmetryMeaningful: boolean;
  caveat?: string;
}

export type AssessmentMeasure = 'max' | 'endurance';

export interface AssessmentResult {
  id: string;
  date: ISODate;
  testId: string;
  measure: AssessmentMeasure;
  /** kg for 'max', repetitions for 'endurance'. */
  left: number | null;
  right: number | null;
  /** Load used for endurance tests (kg). */
  loadKg?: number | null;
  notes?: string;
}

export type Swelling = 'none' | 'mild' | 'moderate' | 'marked';

export interface CheckIn {
  date: ISODate;
  weightKg?: number | null;
  waistCm?: number | null;
  armLCm?: number | null;
  armRCm?: number | null;
  sleepH?: number | null;
  kneePain?: number | null;
  kneeSwelling?: Swelling | null;
  givingWay?: number | null;
  locking?: boolean;
  shoulder?: number | null;
  shoulderNote?: string;
  energy?: number | null;
  note?: string;
  demo?: boolean;
}

export interface PhotoMeta {
  id: string;
  date: ISODate;
  note?: string;
  createdAt: ISODateTime;
}

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface MealTemplate {
  id: string;
  name: string;
  meal: MealSlot;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fibre: number;
  fv: number;
  notes?: string;
}

export interface FoodEntry {
  id: string;
  date: ISODate;
  time?: string;
  meal: MealSlot;
  name: string;
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fibre: number | null;
  fv: number;
  notes?: string;
  demo?: boolean;
}

export type SnackTrigger = 'hunger' | 'habit' | 'boredom' | 'stress' | 'other';

export interface SnackLogEntry {
  id: string;
  date: ISODate;
  time: string;
  food: string;
  hunger: number;
  trigger: SnackTrigger;
  note?: string;
  demo?: boolean;
}

export interface NutritionGoals {
  proteinMin: number;
  proteinMax: number;
  kcalMin: number;
  kcalMax: number;
  fibre: number;
  fv: number;
}

export interface Profile {
  name: string;
  /** Set by the user (or a restored setup file); not shipped in the public code. */
  startWeightKg: number | null;
  experience: string;
  mainGoal: string;
  secondaryGoal: string;
  physiqueGoal: string;
  priorityMuscles: MuscleGroup[];
  gymPerWeek: number;
  gymDuration: string;
  physioPerWeek: number;
  equipment: string[];
  medicalContext: string;
}

export interface Settings {
  programmeStart: ISODate;
  /** Last planned day (inclusive). */
  programmeEnd?: ISODate;
  programmeWeeks: number;
  involvedSide: Side;
  /** Index into programme.runningStages. Changed only by the user. */
  runningStage: number;
  restSound: boolean;
  restVibrate: boolean;
  /** Which end of a rest range the timer starts at. */
  restDefault: 'min' | 'max';
  nutritionEnabled: boolean;
  lastBackupAt?: ISODateTime;
}

export interface ProgrammePhase {
  week: number;
  label: string;
  focus: string;
  /** Shown on the dashboard and in sessions that week. */
  note?: string;
  /** Hide weight-increase suggestions this week. */
  holdLoads?: boolean;
}

export interface VolumeTarget {
  muscle: MuscleGroup;
  /** Target sets per week (for leg muscles, per leg unless left/right given). */
  sets?: number;
  setsMax?: number;
  left?: number;
  right?: number;
}

export interface ProgrammeMeta {
  id: string;
  name: string;
  dates: string;
  priorities: string;
  phases: ProgrammePhase[];
  rules: string[];
  volumeTargets: VolumeTarget[];
  volumeNote: string;
  /** Interval durations in seconds, e.g. [30, 60, ...]. */
  runningStages: number[];
  runningIntervals: number;
  runningRecoverySeconds: number;
}

export interface AppState {
  schemaVersion: number;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  profile: Profile;
  settings: Settings;
  programme: ProgrammeMeta;
  exercises: Record<string, ExerciseDef>;
  templates: SessionTemplate[];
  approvals: Record<string, Approval>;
  changes: ProgrammeChange[];
  schedule: Record<string, PlanOverride>;
  logs: SessionLog[];
  activeLogId: string | null;
  assessmentTests: AssessmentTest[];
  assessments: AssessmentResult[];
  checkins: Record<ISODate, CheckIn>;
  photos: PhotoMeta[];
  nutrition: {
    goals: NutritionGoals;
    templates: MealTemplate[];
    entries: FoodEntry[];
    snacks: SnackLogEntry[];
    fvExtra: Record<ISODate, number>;
  };
  demoLoaded?: boolean;
}
