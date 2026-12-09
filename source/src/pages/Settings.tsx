import { useEffect, useRef, useState } from 'react';
import type { AppState, Domain, ExerciseDef, ItemRole, ItemSection, MuscleGroup, Prescription, SessionItem, SessionTemplate, Side, Tracking } from '../types';
import { MUSCLE_GROUPS } from '../types';
import { useStore } from '../state/store';
import { navigate, useLocation } from '../state/router';
import { useToast } from '../state/toast';
import { useConfirm } from '../state/confirm';
import { Icon } from '../components/Icon';
import { Badge, Chips, Notice, NumberField, PageHead, Sheet, Switch, TextField } from '../components/ui';
import { prescriptionLine } from '../components/domain';
import { MUSCLE_LABEL } from './Progress';
import { addItem, moveItem, removeItem, updateExercise, updateItem } from '../lib/session';
import { describePrescription, fmtRest } from '../lib/prescription';
import { backupSummary, installProgramme, makeBackup, parseBackup, type BackupFile } from '../lib/backup';
import { bodyRows, exerciseLogRows, nutritionRows, toCSV } from '../lib/csv';
import { keepPreRestoreCopy, readPreRestoreCopy, requestPersistence, storageInfo, type StorageInfo } from '../lib/storage';
import { clearPhotos, getPhotos, putPhoto } from '../lib/photos';
import { addSampleData, removeSampleData } from '../data/sample';
import { createInitialState } from '../data/seed';
import { DATA_NOTICE, EVIDENCE, SAFETY } from '../data/content';
import { fmtDate, fmtDateTime, todayISO, weekdayOf } from '../lib/dates';
import { downloadText, fmtSeconds, plural, uid } from '../lib/util';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function stonesAndPounds(kg: number): string {
  const lb = Math.round(kg / 0.45359237);
  return `${Math.floor(lb / 14)} st ${lb % 14} lb`;
}

export function SettingsPage() {
  const { params } = useLocation();
  const section = params.get('section');
  const dataRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (section === 'data') window.setTimeout(() => dataRef.current?.scrollIntoView({ block: 'start' }), 50);
  }, [section]);
  return (
    <>
      <PageHead title="Settings" sub="Profile, programme, data and safety information" />
      <div className="stack-lg">
        <ProfileSection />
        <ProgrammeSection />
        <ProgrammeEditor />
        <PreferencesSection />
        <section ref={dataRef} id="data">
          <DataSection />
        </section>
        <AboutSection />
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */

function ProfileSection() {
  const { state } = useStore();
  const [open, setOpen] = useState(false);
  const p = state.profile;
  return (
    <section className="card" aria-labelledby="profile-title">
      <div className="card-title">
        <h2 id="profile-title">Profile and goals</h2>
        <button className="btn small" onClick={() => setOpen(true)}>
          <Icon name="edit" /> Edit
        </button>
      </div>
      <dl className="kv">
        {p.name && (
          <>
            <dt>Name</dt>
            <dd>{p.name}</dd>
          </>
        )}
        <dt>Starting weight</dt>
        <dd>{p.startWeightKg ? `${p.startWeightKg} kg (${stonesAndPounds(p.startWeightKg)})` : 'Not set'}</dd>
        <dt>Experience</dt>
        <dd>{p.experience}</dd>
        <dt>Main goal</dt>
        <dd>{p.mainGoal}</dd>
        <dt>Also</dt>
        <dd>{p.secondaryGoal}</dd>
        <dt>Physique</dt>
        <dd>{p.physiqueGoal}</dd>
        <dt>Training</dt>
        <dd>
          Gym {p.gymPerWeek}× a week ({p.gymDuration}), physio {p.physioPerWeek}× a week
        </dd>
        <dt>Equipment</dt>
        <dd>{p.equipment.join(', ')}</dd>
        <dt>Medical context</dt>
        <dd>{p.medicalContext || <span className="faint">Not set. Add it here or restore your setup file.</span>}</dd>
      </dl>
      {open && <ProfileSheet onClose={() => setOpen(false)} />}
    </section>
  );
}

function ProfileSheet({ onClose }: { onClose: () => void }) {
  const { state, update } = useStore();
  const [p, setP] = useState(state.profile);
  return (
    <Sheet
      open
      onClose={onClose}
      title="Edit profile"
      footer={
        <button
          className="btn primary"
          onClick={() => {
            update((d) => (d.profile = p));
            onClose();
          }}
        >
          Save profile
        </button>
      }
    >
      <div className="stack">
        <TextField label="Name (optional)" value={p.name} onChange={(v) => setP({ ...p, name: v })} />
        <NumberField label="Starting weight" suffix="kg" value={p.startWeightKg} onChange={(v) => setP({ ...p, startWeightKg: v })} />
        <TextField label="Experience" value={p.experience} onChange={(v) => setP({ ...p, experience: v })} />
        <TextField label="Main goal" value={p.mainGoal} onChange={(v) => setP({ ...p, mainGoal: v })} />
        <TextField label="Also" value={p.secondaryGoal} onChange={(v) => setP({ ...p, secondaryGoal: v })} />
        <TextField label="Physique goal" value={p.physiqueGoal} onChange={(v) => setP({ ...p, physiqueGoal: v })} />
        <div>
          <span className="field-label">Priority muscles (shown in bold on the weekly sets chart)</span>
          <div className="chips">
            {MUSCLE_GROUPS.map((m) => (
              <button
                key={m}
                type="button"
                className="chip compact"
                aria-pressed={p.priorityMuscles.includes(m)}
                onClick={() => setP({ ...p, priorityMuscles: p.priorityMuscles.includes(m) ? p.priorityMuscles.filter((x) => x !== m) : [...p.priorityMuscles, m] })}
              >
                {MUSCLE_LABEL[m]}
              </button>
            ))}
          </div>
        </div>
        <TextField label="Gym session length" value={p.gymDuration} onChange={(v) => setP({ ...p, gymDuration: v })} />
        <TextField
          label="Equipment (comma separated)"
          value={p.equipment.join(', ')}
          onChange={(v) =>
            setP({
              ...p,
              equipment: v
                .split(',')
                .map((x) => x.trim())
                .filter(Boolean),
            })
          }
          multiline
        />
        <TextField label="Medical context" value={p.medicalContext} onChange={(v) => setP({ ...p, medicalContext: v })} multiline />
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */

function ProgrammeSection() {
  const { state, update } = useStore();
  const confirm = useConfirm();
  const toast = useToast();
  const s = state.settings;
  const stages = state.programme.runningStages;
  return (
    <section className="card" aria-labelledby="prog-title">
      <h2 id="prog-title">Programme</h2>
      <p className="small muted" style={{ margin: '4px 0 12px' }}>
        {state.programme.name}, {state.programme.dates}
      </p>
      <div className="stack">
        <div className="grid-2">
          <TextField
            label="Start date"
            type="date"
            value={s.programmeStart}
            onChange={async (v) => {
              if (!v) return;
              if (state.logs.some((l) => l.plannedKey) && !(await confirm({ title: 'Change the start date?', body: 'Every planned session shifts with it. Logged sessions are kept.', confirmLabel: 'Change date' }))) return;
              update((d) => (d.settings.programmeStart = v));
            }}
          />
          <TextField label="Last day" type="date" value={s.programmeEnd ?? ''} onChange={(v) => update((d) => (d.settings.programmeEnd = v || undefined))} />
        </div>
        {weekdayOf(s.programmeStart) !== 1 && <p className="xsmall faint">This date is a {WEEKDAYS[weekdayOf(s.programmeStart) - 1]}. Sessions follow the weekday pattern from this date.</p>}
        <NumberField label="Length" suffix="weeks" value={s.programmeWeeks} onChange={(v) => v && v >= 1 && v <= 52 && update((d) => (d.settings.programmeWeeks = Math.round(v)))} />
        <div>
          <span className="field-label">Involved (injured) knee, used for symmetry ratios</span>
          <Chips<Side>
            label="Involved side"
            allowClear={false}
            options={[
              { value: 'L', label: 'Left' },
              { value: 'R', label: 'Right' },
            ]}
            value={s.involvedSide}
            onChange={(v) => v && update((d) => (d.settings.involvedSide = v))}
          />
        </div>
        <button className="btn" onClick={() => navigate('physio', { tab: 'running' })}>
          <Icon name="run" /> Running stage: {state.programme.runningIntervals} × {fmtSeconds(stages[s.runningStage] ?? stages[0])}
        </button>
        <details className="cues">
          <summary>Programme rules</summary>
          <ul className="plain small">
            {state.programme.rules.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </details>
        <button
          className="btn ghost small"
          style={{ alignSelf: 'flex-start' }}
          onClick={async () => {
            if (
              await confirm({
                title: 'Reset to the original programme?',
                body: 'This restores the 7 December – 13 January sessions, dates and running stage 1, and clears calendar moves. Logged sessions are kept.',
                confirmLabel: 'Reset programme',
              })
            ) {
              update((d) => installProgramme(d));
              toast('Programme reset');
            }
          }}
        >
          <Icon name="restart" /> Reset programme to the original plan
        </button>
      </div>
    </section>
  );
}

function PreferencesSection() {
  const { state, update } = useStore();
  const s = state.settings;
  return (
    <section className="card" aria-labelledby="pref-title">
      <h2 id="pref-title" style={{ marginBottom: 8 }}>
        Preferences
      </h2>
      <Switch checked={s.restSound} onChange={(v) => update((d) => (d.settings.restSound = v))} label="Rest timer sound" />
      <Switch checked={s.restVibrate} onChange={(v) => update((d) => (d.settings.restVibrate = v))} label="Rest timer vibration" hint="On phones that support it" />
      <div style={{ marginTop: 10 }}>
        <span className="field-label">Rest timer starts at the</span>
        <Chips
          label="Rest default"
          allowClear={false}
          options={[
            { value: 'min', label: 'Shorter end of the range' },
            { value: 'max', label: 'Longer end' },
          ]}
          value={s.restDefault}
          onChange={(v) => v && update((d) => (d.settings.restDefault = v))}
        />
      </div>
      <div style={{ marginTop: 12 }}>
        <Switch checked={s.nutritionEnabled} onChange={(v) => update((d) => (d.settings.nutritionEnabled = v))} label="Nutrition tracking" hint="Optional. Hides the dashboard tile when off." />
      </div>
      <p className="xsmall faint" style={{ marginTop: 8 }}>
        Weights are in kilograms throughout. For dumbbell exercises, log the weight of one dumbbell.
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Programme editor                                                    */
/* ------------------------------------------------------------------ */

function ProgrammeEditor() {
  const { state } = useStore();
  const [template, setTemplate] = useState<string | null>(null);
  const [exercise, setExercise] = useState<string | 'new' | null>(null);
  const exercises = Object.values(state.exercises).filter((e) => !e.archived);
  return (
    <section className="card" aria-labelledby="editor-title">
      <h2 id="editor-title">Edit programme</h2>
      <p className="small muted" style={{ margin: '4px 0 12px' }}>
        Change sessions, exercises, rep targets, RIR and supersets. Past sessions keep the prescription that applied at the time, and every change is recorded under Progress › Training.
      </p>
      <h3 className="section-title" style={{ marginTop: 6 }}>
        Sessions
      </h3>
      <ul className="list">
        {[...state.templates]
          .sort((a, b) => a.weekday - b.weekday)
          .map((t) => (
            <li key={t.id}>
              <button className="switch" onClick={() => setTemplate(t.id)}>
                <span className="grow">
                  <span style={{ display: 'block', fontWeight: 600 }}>
                    {WEEKDAYS[t.weekday - 1]}: {t.name}
                  </span>
                  <span className="small muted">
                    {t.focus}
                    {t.kind !== 'rest' ? `, ${plural(t.items.length, 'exercise')}` : ''}
                  </span>
                </span>
                <Icon name="chevronRight" width={18} height={18} />
              </button>
            </li>
          ))}
      </ul>
      <h3 className="section-title">Exercise library</h3>
      <ul className="list">
        {exercises.map((e) => (
          <li key={e.id}>
            <button className="switch" onClick={() => setExercise(e.id)}>
              <span className="grow">
                <span style={{ display: 'block', fontWeight: 600 }}>{e.name}</span>
                <span className="small muted">
                  {e.domain === 'gym' ? 'Gym' : e.domain === 'running' ? 'Running' : 'Physio'}
                  {e.domain === 'gym' && e.increment ? `, +${e.increment} kg steps` : ''}
                  {e.sides === 'lr' ? ', left and right logged separately' : ''}
                  {e.progression === 'clinician' ? ', clinician-controlled' : ''}
                </span>
              </span>
              <Icon name="chevronRight" width={18} height={18} />
            </button>
          </li>
        ))}
      </ul>
      <button className="btn block" style={{ marginTop: 12 }} onClick={() => setExercise('new')}>
        <Icon name="plus" /> New exercise
      </button>
      {template && <TemplateSheet id={template} onClose={() => setTemplate(null)} />}
      {exercise && <ExerciseSheet id={exercise === 'new' ? null : exercise} onClose={() => setExercise(null)} />}
    </section>
  );
}

function TemplateSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, update } = useStore();
  const t = state.templates.find((x) => x.id === id);
  const [editItem, setEditItem] = useState<string | 'new' | null>(null);
  if (!t) return null;
  const setField = (patch: Partial<SessionTemplate>) =>
    update((d) => {
      const x = d.templates.find((y) => y.id === id);
      if (!x) return;
      if (patch.weekday && patch.weekday !== x.weekday) {
        d.changes.push({ id: uid('chg'), at: new Date().toISOString(), kind: 'session', templateId: id, summary: `${x.name} moved from ${WEEKDAYS[x.weekday - 1]} to ${WEEKDAYS[patch.weekday - 1]}` });
      }
      Object.assign(x, patch);
    });
  return (
    <Sheet open onClose={onClose} title={t.name}>
      <div className="stack">
        <TextField label="Session name" value={t.name} onChange={(v) => setField({ name: v })} />
        <TextField label="Focus" value={t.focus} onChange={(v) => setField({ focus: v })} />
        <div>
          <span className="field-label">Default day</span>
          <Chips label="Default day" compact allowClear={false} options={WEEKDAYS.map((w, i) => ({ value: i + 1, label: w.slice(0, 3) }))} value={t.weekday} onChange={(v) => v && setField({ weekday: v })} />
          <p className="xsmall faint" style={{ marginTop: 6 }}>
            Changes the planned day in every week. Sessions you moved by hand stay where you put them.
          </p>
        </div>
        {t.kind !== 'rest' && (
          <>
            <h3 className="section-title">Exercises</h3>
            <ul className="list">
              {t.items.map((i, idx) => {
                const ex = state.exercises[i.exerciseId];
                const name = i.label ?? ex?.name ?? 'Unknown exercise';
                return (
                  <li key={i.id}>
                    <div className="row" style={{ alignItems: 'flex-start' }}>
                      <div className="grow">
                        <div style={{ fontWeight: 600 }}>
                          {i.superset && <span className="ss-tag">{i.superset}</span>}
                          {name}
                        </div>
                        <div className="small muted">
                          {prescriptionLine(i.prescription, ex?.tracking)}
                          {i.superset && i.prescription.restMin === undefined ? ', straight to partner' : `, ${fmtRest(i.prescription).toLowerCase()}`}
                        </div>
                        {i.phases?.map((ph) => (
                          <div key={ph.note} className="xsmall faint">
                            {ph.note}
                          </div>
                        ))}
                        <div className="badges" style={{ marginTop: 4 }}>
                          <Badge tone={i.role === 'programme' ? 'neutral' : i.role === 'prescribed' ? 'info' : 'warn'}>{i.role === 'programme' ? 'Gym programme' : i.role === 'prescribed' ? 'Physio-prescribed' : 'Proposed'}</Badge>
                          {i.optional && <Badge tone="neutral">Optional</Badge>}
                        </div>
                      </div>
                      <div className="row" style={{ gap: 0 }}>
                        <button className="icon-btn" disabled={idx === 0} onClick={() => update((d) => moveItem(d, t.id, i.id, -1))} aria-label={`Move ${name} up`}>
                          <Icon name="up" />
                        </button>
                        <button className="icon-btn" disabled={idx === t.items.length - 1} onClick={() => update((d) => moveItem(d, t.id, i.id, 1))} aria-label={`Move ${name} down`}>
                          <Icon name="down" />
                        </button>
                        <button className="icon-btn" onClick={() => setEditItem(i.id)} aria-label={`Edit ${name}`}>
                          <Icon name="edit" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            <button className="btn block" onClick={() => setEditItem('new')}>
              <Icon name="plus" /> Add exercise to {t.name}
            </button>
          </>
        )}
      </div>
      {editItem && <ItemSheet template={t} itemId={editItem === 'new' ? null : editItem} onClose={() => setEditItem(null)} />}
    </Sheet>
  );
}

function sectionFor(kind: SessionTemplate['kind'], ex: ExerciseDef | undefined, role: ItemRole): ItemSection {
  if (ex?.domain === 'running') return 'running';
  if (kind === 'gym') return ex?.domain === 'gym' ? 'main' : ex?.domain === 'shoulder' ? 'activation' : 'knee';
  if (role === 'proposed') return 'proposed';
  return ex?.domain === 'shoulder' ? 'shoulder' : 'knee';
}

function ItemSheet({ template, itemId, onClose }: { template: SessionTemplate; itemId: string | null; onClose: () => void }) {
  const { state, update } = useStore();
  const confirm = useConfirm();
  const toast = useToast();
  const existing = itemId ? template.items.find((i) => i.id === itemId) : undefined;
  const [exerciseId, setExerciseId] = useState(
    existing?.exerciseId ?? Object.values(state.exercises).find((e) => !e.archived && (template.kind === 'gym' ? e.domain === 'gym' : e.domain !== 'gym'))?.id ?? '',
  );
  const ex = state.exercises[exerciseId];
  const [role, setRole] = useState<ItemRole>(existing?.role ?? (ex?.domain === 'gym' ? 'programme' : 'prescribed'));
  const [p, setP] = useState<Prescription>(existing?.prescription ?? { sets: 2, repMin: 8, repMax: 12, restMin: template.kind === 'gym' ? 90 : undefined, restMax: template.kind === 'gym' ? 90 : undefined, rirMin: template.kind === 'gym' ? 1 : undefined, rirMax: template.kind === 'gym' ? 2 : undefined });
  const [label, setLabel] = useState(existing?.label ?? '');
  const [superset, setSuperset] = useState(existing?.superset ?? '');
  const [sidesOnly, setSidesOnly] = useState<Side | 'both'>(existing?.sidesOnly ?? 'both');
  const [optional, setOptional] = useState(!!existing?.optional);
  const [trimFirst, setTrimFirst] = useState(!!existing?.trimFirst);
  const [reason, setReason] = useState('');
  const isGymEx = ex?.domain === 'gym';
  const isRunning = !!existing?.runningStage;

  const save = () => {
    if (!ex) return;
    const clean: Prescription = { ...p, repMax: Math.max(p.repMin, p.repMax), restMax: p.restMin === undefined ? undefined : Math.max(p.restMin, p.restMax ?? p.restMin) };
    if (!clean.setsMax || clean.setsMax <= clean.sets) delete clean.setsMax;
    if (clean.rirMin === undefined) delete clean.rirMax;
    const patch: Partial<SessionItem> = {
      label: label.trim() || undefined,
      superset: superset.trim().toUpperCase() || undefined,
      sidesOnly: ex.sides === 'lr' && sidesOnly !== 'both' ? sidesOnly : undefined,
      optional: optional || undefined,
      trimFirst: trimFirst || undefined,
    };
    update((d) => {
      if (existing) {
        updateItem(d, template.id, existing.id, { prescription: clean, patch }, reason || undefined);
      } else {
        let approvalId: string | undefined;
        if (role === 'proposed') {
          approvalId = uid('appr-');
          d.approvals[approvalId] = { id: approvalId, label: `${template.name}: ${patch.label ?? ex.name}`, detail: 'A proposed addition. Locked until your physiotherapist approves it.', kind: 'proposed-exercise', approved: false };
        }
        const item: Omit<SessionItem, 'id'> = { exerciseId: ex.id, role: isGymEx ? 'programme' : role, section: sectionFor(template.kind, ex, role), prescription: clean, ...patch, ...(approvalId ? { approvalId } : {}) };
        addItem(d, template.id, item, reason || undefined);
      }
    });
    toast(existing ? 'Exercise updated' : 'Exercise added');
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={existing ? `Edit ${existing.label ?? ex?.name ?? 'exercise'}` : `Add to ${template.name}`}
      footer={
        <>
          {existing && (
            <button
              className="btn danger"
              onClick={async () => {
                if (!(await confirm({ title: `Remove ${existing.label ?? ex?.name} from ${template.name}?`, body: 'Past logs are kept.', confirmLabel: 'Remove', danger: true }))) return;
                update((d) => removeItem(d, template.id, existing.id, reason || undefined));
                onClose();
              }}
            >
              Remove
            </button>
          )}
          <button className="btn primary" onClick={save} disabled={!ex}>
            Save exercise
          </button>
        </>
      }
    >
      <div className="stack">
        {!existing && (
          <label className="field">
            <span>Exercise</span>
            <select
              className="input"
              value={exerciseId}
              onChange={(e) => {
                setExerciseId(e.target.value);
                const next = state.exercises[e.target.value];
                setRole(next?.domain === 'gym' ? 'programme' : 'prescribed');
              }}
            >
              {Object.values(state.exercises)
                .filter((e) => !e.archived)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
            </select>
          </label>
        )}
        {!existing && !isGymEx && (
          <div>
            <span className="field-label">Source</span>
            <Chips<ItemRole>
              label="Source"
              allowClear={false}
              options={[
                { value: 'prescribed', label: 'Prescribed by physio' },
                { value: 'proposed', label: 'Proposed, needs approval' },
              ]}
              value={role}
              onChange={(v) => v && setRole(v)}
            />
          </div>
        )}
        {ex && !isGymEx && (
          <Notice tone="info" icon="clipboard">
            {isRunning ? 'Interval length comes from the running stage on the Physio page.' : 'Enter the prescription exactly as your physiotherapist gave it. The app will not progress it.'}
          </Notice>
        )}
        <TextField label="Name in this session (optional)" value={label} onChange={setLabel} placeholder={ex?.name} />
        {!isRunning && (
          <div className="grid-2">
            <NumberField label="Sets" value={p.sets} onChange={(v) => setP({ ...p, sets: Math.max(1, Math.round(v ?? 1)) })} />
            <NumberField label="Up to sets (optional)" value={p.setsMax ?? null} onChange={(v) => setP({ ...p, setsMax: v ? Math.round(v) : undefined })} />
            <NumberField label="Reps from" value={p.repMin} onChange={(v) => setP({ ...p, repMin: Math.max(1, Math.round(v ?? 1)) })} />
            <NumberField label="Reps to" value={p.repMax} onChange={(v) => setP({ ...p, repMax: Math.max(1, Math.round(v ?? 1)) })} />
            <NumberField label="Rest from" suffix="s" value={p.restMin ?? null} onChange={(v) => setP({ ...p, restMin: v ?? undefined })} placeholder="as needed" />
            <NumberField label="Rest to" suffix="s" value={p.restMax ?? null} onChange={(v) => setP({ ...p, restMax: v ?? undefined })} placeholder="as needed" />
            {isGymEx && (
              <>
                <NumberField label="RIR from" value={p.rirMin ?? null} onChange={(v) => setP({ ...p, rirMin: v ?? undefined })} />
                <NumberField label="RIR to" value={p.rirMax ?? null} onChange={(v) => setP({ ...p, rirMax: v ?? undefined })} />
              </>
            )}
          </div>
        )}
        {ex?.sides === 'lr' && (
          <div>
            <span className="field-label">Sides in this session</span>
            <Chips<Side | 'both'>
              label="Sides"
              allowClear={false}
              options={[
                { value: 'both', label: 'Both, logged separately' },
                { value: 'L', label: 'Left only' },
                { value: 'R', label: 'Right only' },
              ]}
              value={sidesOnly}
              onChange={(v) => v && setSidesOnly(v)}
            />
          </div>
        )}
        {isGymEx && (
          <>
            <TextField label="Superset position (optional)" value={superset} onChange={setSuperset} placeholder="e.g. A1 or A2" />
            <p className="xsmall faint" style={{ marginTop: -6 }}>
              Give two neighbouring exercises A1 and A2 to alternate them. Leave A1’s rest empty so you go straight to A2; A2’s rest applies after each pair.
            </p>
            <Switch checked={optional} onChange={setOptional} label="Optional" hint="Not needed for the session to count as complete" />
            <Switch checked={trimFirst} onChange={setTrimFirst} label="Trim first if short on time" />
          </>
        )}
        {!isGymEx && !isRunning && <Switch checked={!!p.tbc} onChange={(v) => setP({ ...p, tbc: v || undefined })} label="Sets and reps still to be confirmed with physio" />}
        <TextField label="Note (optional)" value={p.note ?? ''} onChange={(v) => setP({ ...p, note: v || undefined })} placeholder="e.g. Alternate slow and explosive reps" />
        <TextField label="Reason for change (recorded in history)" value={reason} onChange={setReason} placeholder="e.g. Physio updated on 8 Dec" />
        {existing && <p className="xsmall faint">Current: {describePrescription(existing.prescription)}</p>}
        {existing?.phases?.length ? (
          <p className="xsmall faint">Week rules that still apply: {existing.phases.map((ph) => ph.note).join(' ')}</p>
        ) : null}
      </div>
    </Sheet>
  );
}

function ExerciseSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { update, state } = useStore();
  const existing = id ? state.exercises[id] : undefined;
  const [e, setE] = useState<ExerciseDef>(
    () =>
      existing ?? {
        id: uid('ex-'),
        name: '',
        domain: 'gym',
        primary: [],
        secondary: [],
        tracking: 'weight-reps',
        sides: 'none',
        increment: 2.5,
        progression: 'double',
        cues: [],
        setupNotes: '',
        startWeightKg: null,
      },
  );
  const toggleMuscle = (k: 'primary' | 'secondary', m: MuscleGroup) => setE({ ...e, [k]: e[k].includes(m) ? e[k].filter((x) => x !== m) : [...e[k], m] });
  return (
    <Sheet
      open
      onClose={onClose}
      title={existing ? existing.name : 'New exercise'}
      footer={
        <button
          className="btn primary"
          disabled={!e.name.trim()}
          onClick={() => {
            update((d) => {
              const next: ExerciseDef = { ...e, name: e.name.trim(), cues: e.cues.map((c) => c.trim()).filter(Boolean), progression: e.domain === 'gym' ? 'double' : 'clinician' };
              if (existing) updateExercise(d, existing.id, next);
              else {
                d.exercises[next.id] = next;
                d.changes.push({ id: uid('chg'), at: new Date().toISOString(), kind: 'exercise', exerciseId: next.id, summary: `New exercise: ${next.name}` });
              }
            });
            onClose();
          }}
        >
          Save exercise
        </button>
      }
    >
      <div className="stack">
        <TextField label="Name" value={e.name} onChange={(v) => setE({ ...e, name: v })} />
        {!existing && (
          <div>
            <span className="field-label">Type</span>
            <Chips<Domain>
              label="Exercise type"
              allowClear={false}
              options={[
                { value: 'gym', label: 'Gym' },
                { value: 'knee', label: 'Physio' },
              ]}
              value={e.domain}
              onChange={(v) => v && setE({ ...e, domain: v, increment: v === 'gym' ? 2.5 : 0 })}
            />
          </div>
        )}
        {e.domain !== 'gym' && (
          <Notice tone="info" icon="clipboard">
            Physiotherapy exercises are always clinician-controlled: no automatic progression.
          </Notice>
        )}
        {e.tracking !== 'seconds' && (
          <div>
            <span className="field-label">Recording</span>
            <Chips<Tracking>
              label="Recording"
              allowClear={false}
              options={[
                { value: 'weight-reps', label: 'Weight and reps' },
                { value: 'reps', label: 'Reps only' },
              ]}
              value={e.tracking}
              onChange={(v) => v && setE({ ...e, tracking: v })}
            />
          </div>
        )}
        <Switch checked={e.sides === 'lr'} onChange={(v) => setE({ ...e, sides: v ? 'lr' : 'none' })} label="Record left and right separately" />
        {e.domain === 'gym' && (
          <>
            <NumberField label="Smallest practical increment" suffix="kg" value={e.increment} onChange={(v) => setE({ ...e, increment: v ?? 0 })} />
            <NumberField label="Starting weight (used before the first log)" suffix="kg" value={e.startWeightKg ?? null} onChange={(v) => setE({ ...e, startWeightKg: v })} />
          </>
        )}
        <div>
          <span className="field-label">Muscles (counted in weekly sets)</span>
          <div className="chips">
            {MUSCLE_GROUPS.map((m) => (
              <button key={m} type="button" className="chip compact" aria-pressed={e.primary.includes(m)} onClick={() => toggleMuscle('primary', m)}>
                {MUSCLE_LABEL[m]}
              </button>
            ))}
          </div>
        </div>
        <TextField label="Coaching cues (one per line)" value={e.cues.join('\n')} onChange={(v) => setE({ ...e, cues: v.split('\n') })} multiline />
        <TextField label="Set-up notes" value={e.setupNotes} onChange={(v) => setE({ ...e, setupNotes: v })} />
        {existing && <p className="xsmall faint">Renaming keeps the old name on past logs.</p>}
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */

function DataSection() {
  const { state, update, replace, saveError, storageAvailable } = useStore();
  const confirm = useConfirm();
  const toast = useToast();
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [withPhotos, setWithPhotos] = useState(false);
  const [pending, setPending] = useState<{ backup: BackupFile; state: AppState } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const pre = readPreRestoreCopy();

  useEffect(() => {
    void storageInfo().then(setInfo);
  }, [state.updatedAt]);

  const stamp = todayISO();

  const backup = async () => {
    const photos = withPhotos ? await getPhotos(state.photos.map((p) => p.id)) : undefined;
    downloadText(`strength-recovery-backup-${stamp}.json`, JSON.stringify(makeBackup(state, photos), null, 1), 'application/json');
    update((d) => (d.settings.lastBackupAt = new Date().toISOString()));
    toast('Backup downloaded');
  };

  const onFile = async (f: File) => {
    setError(null);
    const r = parseBackup(await f.text());
    if (!r.ok) setError(r.error);
    else setPending({ backup: r.backup, state: r.state });
  };

  const restore = async () => {
    if (!pending) return;
    keepPreRestoreCopy(state);
    if (pending.backup.photos?.length) {
      for (const p of pending.backup.photos) await putPhoto(p.id, p.dataUrl).catch(() => undefined);
    }
    replace(pending.state);
    setPending(null);
    toast('Backup restored');
  };

  const sum = backupSummary(state);
  const pendingSum = pending ? backupSummary(pending.state) : null;

  return (
    <div className="card" aria-labelledby="data-title">
      <h2 id="data-title" style={{ marginBottom: 10 }}>
        Your data
      </h2>
      <Notice tone="warn" icon="alert">
        {DATA_NOTICE}
      </Notice>
      {!storageAvailable && <Notice tone="alert">This browser is blocking storage (for example in private browsing). Nothing will be saved after you close the page.</Notice>}
      {saveError && <Notice tone="alert">{saveError}</Notice>}

      <dl className="kv" style={{ marginTop: 14 }}>
        <dt>Stored here</dt>
        <dd>
          {plural(sum.sessions, 'session')}, {plural(sum.checkins, 'check-in')}, {plural(sum.foods, 'food entry', 'food entries')}, {plural(sum.assessments, 'test result')}, {plural(sum.photos, 'photo')}
        </dd>
        <dt>Last backup</dt>
        <dd>{state.settings.lastBackupAt ? fmtDateTime(state.settings.lastBackupAt) : 'Never'}</dd>
        {info?.usedBytes != null && (
          <>
            <dt>Space used</dt>
            <dd>{(info.usedBytes / 1024 / 1024).toFixed(1)} MB</dd>
          </>
        )}
        {info?.persisted != null && (
          <>
            <dt>Protected storage</dt>
            <dd>{info.persisted ? 'Yes, the browser will not clear it automatically' : 'No, the browser may clear it if space runs low'}</dd>
          </>
        )}
      </dl>
      {info?.persisted === false && (
        <button
          className="btn small"
          style={{ marginTop: 10 }}
          onClick={async () => {
            const ok = await requestPersistence();
            toast(ok ? 'Storage protected' : 'The browser declined. Back up regularly instead.');
            setInfo(await storageInfo());
          }}
        >
          Ask the browser to keep this data
        </button>
      )}

      <h3 className="section-title">Backup and restore</h3>
      {state.photos.length > 0 && <Switch checked={withPhotos} onChange={setWithPhotos} label="Include progress photos in the backup" hint="Makes the file larger" />}
      <div className="grid-2" style={{ marginTop: 8 }}>
        <button className="btn primary" onClick={backup}>
          <Icon name="download" /> Download backup
        </button>
        <button className="btn" onClick={() => fileRef.current?.click()}>
          <Icon name="upload" /> Restore backup
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void onFile(f);
        }}
      />
      {error && (
        <div style={{ marginTop: 10 }}>
          <Notice tone="alert">{error}</Notice>
        </div>
      )}
      {pre && (
        <button
          className="btn small ghost"
          style={{ marginTop: 8 }}
          onClick={async () => {
            if (await confirm({ title: 'Undo the last restore?', body: `Go back to the data you had on ${fmtDateTime(pre.savedAt)}.`, confirmLabel: 'Undo restore' })) replace(pre.state);
          }}
        >
          Undo last restore
        </button>
      )}

      <h3 className="section-title">Export for spreadsheets</h3>
      <div className="grid-2">
        <button className="btn" onClick={() => downloadText(`strength-recovery-exercise-log-${stamp}.csv`, toCSV(exerciseLogRows(state)), 'text/csv;charset=utf-8')}>
          Exercise log (CSV)
        </button>
        <button className="btn" onClick={() => downloadText(`strength-recovery-body-${stamp}.csv`, toCSV(bodyRows(state)), 'text/csv;charset=utf-8')}>
          Body and recovery (CSV)
        </button>
        <button className="btn" onClick={() => downloadText(`strength-recovery-nutrition-${stamp}.csv`, toCSV(nutritionRows(state)), 'text/csv;charset=utf-8')}>
          Nutrition (CSV)
        </button>
      </div>

      <h3 className="section-title">Sample data</h3>
      <p className="small muted" style={{ marginBottom: 8 }}>
        Adds two weeks of example sessions, check-ins and meals before your start date so you can explore the charts. Sample records are labelled and can be removed in one tap.
      </p>
      {state.demoLoaded || state.logs.some((l) => l.demo) ? (
        <button className="btn" onClick={() => update((d) => removeSampleData(d))}>
          Remove sample data
        </button>
      ) : (
        <button className="btn" onClick={() => update((d) => addSampleData(d))}>
          Load sample data
        </button>
      )}

      <h3 className="section-title">Previous Gym Tracker</h3>
      <p className="small muted" style={{ marginBottom: 8 }}>
        Your earlier single-page Gym Tracker is still available, with the logs saved on this device.
      </p>
      <a className="btn" href="./legacy/" target="_blank" rel="noopener">
        Open the previous Gym Tracker
      </a>

      <h3 className="section-title">Start again</h3>
      <button className="btn danger" onClick={() => setResetOpen(true)}>
        <Icon name="trash" /> Erase all data
      </button>

      {pending && pendingSum && (
        <Sheet
          open
          onClose={() => setPending(null)}
          title="Restore this backup?"
          footer={
            <>
              <button className="btn" onClick={() => setPending(null)}>
                Cancel
              </button>
              <button className="btn primary" onClick={() => void restore()}>
                Replace my data
              </button>
            </>
          }
        >
          <div className="stack">
            <p>Backup from {fmtDateTime(pending.backup.exportedAt)}.</p>
            <p className="muted small">
              Contains {plural(pendingSum.sessions, 'session')}, {plural(pendingSum.checkins, 'check-in')}, {plural(pendingSum.foods, 'food entry', 'food entries')}, {plural(pendingSum.assessments, 'test result')}
              {pending.backup.photos?.length ? ` and ${plural(pending.backup.photos.length, 'photo')}` : ''}.
            </p>
            {pending.backup.schemaVersion < 2 && <p className="small">This file is from the previous programme. It will be set up with the current programme; its logs are kept.</p>}
            <Notice tone="warn">This replaces everything currently stored in this browser. A copy of your current data is kept so you can undo once.</Notice>
          </div>
        </Sheet>
      )}
      {resetOpen && <ResetSheet onClose={() => setResetOpen(false)} />}
    </div>
  );
}

function ResetSheet({ onClose }: { onClose: () => void }) {
  const { state, replace } = useStore();
  const [text, setText] = useState('');
  return (
    <Sheet
      open
      onClose={onClose}
      title="Erase all data"
      footer={
        <button
          className="btn danger"
          disabled={text.trim().toUpperCase() !== 'ERASE'}
          onClick={async () => {
            keepPreRestoreCopy(state);
            await clearPhotos().catch(() => undefined);
            replace(createInitialState());
            onClose();
          }}
        >
          Erase everything
        </button>
      }
    >
      <div className="stack">
        <p>This removes every session, check-in, meal, test result and photo from this browser and restores the original programme.</p>
        <Notice tone="alert">Download a backup first if you might want this data again.</Notice>
        <TextField label="Type ERASE to confirm" value={text} onChange={setText} />
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */

function AboutSection() {
  const { state } = useStore();
  return (
    <>
      <section className="card" aria-labelledby="safety-title">
        <h2 id="safety-title" style={{ marginBottom: 10 }}>
          Safety and scope
        </h2>
        <div className="stack small muted">
          <p>{SAFETY.notMedical}</p>
          <p>{SAFETY.noEscalation}</p>
          <p>{SAFETY.running}</p>
          <p>{SAFETY.acl}</p>
          <p>{SAFETY.symmetry}</p>
          <p>{SAFETY.noRetest}</p>
          <p>{SAFETY.neuro}</p>
          <p>
            {SAFETY.clinicalReview} {SAFETY.kneeLoad}
          </p>
        </div>
      </section>
      <section className="card" aria-labelledby="evidence-title">
        <h2 id="evidence-title" style={{ marginBottom: 10 }}>
          {EVIDENCE.title}
        </h2>
        <ul className="plain small">
          {EVIDENCE.points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <p className="small muted" style={{ marginTop: 10 }}>
          {EVIDENCE.caveat}
        </p>
        <p className="xsmall faint" style={{ marginTop: 10 }}>
          Source: {EVIDENCE.source}
        </p>
      </section>
      <p className="xsmall faint" style={{ textAlign: 'center' }}>
        Strength &amp; Recovery 2.0, programme from {fmtDate(state.settings.programmeStart)}. Runs entirely in your browser; no account, no server.
      </p>
    </>
  );
}
