import { useMemo, useState } from 'react';
import type { FoodEntry, MealSlot, MealTemplate, SnackLogEntry, SnackTrigger } from '../types';
import { useStore } from '../state/store';
import { useToday } from '../state/selectors';
import { useToast } from '../state/toast';
import { Icon } from '../components/Icon';
import { Chips, Notice, NumberField, PageHead, Sheet, Stepper, Switch, TextField } from '../components/ui';
import { addDays, fmtLong, fmtShort, nowTime } from '../lib/dates';
import { fmtNum, uid } from '../lib/util';

const SLOTS: { value: MealSlot; label: string }[] = [
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'lunch', label: 'Lunch' },
  { value: 'dinner', label: 'Dinner' },
  { value: 'snack', label: 'Snacks' },
];

const TRIGGERS: { value: SnackTrigger; label: string }[] = [
  { value: 'hunger', label: 'Hunger' },
  { value: 'habit', label: 'Habit' },
  { value: 'boredom', label: 'Boredom' },
  { value: 'stress', label: 'Stress' },
  { value: 'other', label: 'Other' },
];

export function NutritionPage() {
  const { state, update } = useStore();
  const today = useToday();
  const [date, setDate] = useState(today);
  const [adding, setAdding] = useState<{ entry: FoodEntry | null; slot: MealSlot } | null>(null);
  const [snackOpen, setSnackOpen] = useState<SnackLogEntry | 'new' | null>(null);
  const [goalsOpen, setGoalsOpen] = useState(false);

  if (!state.settings.nutritionEnabled) {
    return (
      <>
        <PageHead title="Nutrition" />
        <div className="card">
          <p className="muted">Nutrition tracking is optional and currently switched off.</p>
          <button className="btn primary" style={{ marginTop: 12 }} onClick={() => update((d) => (d.settings.nutritionEnabled = true))}>
            Turn on nutrition tracking
          </button>
        </div>
      </>
    );
  }

  const g = state.nutrition.goals;
  const entries = state.nutrition.entries.filter((e) => e.date === date).sort((a, b) => ((a.time ?? '') < (b.time ?? '') ? -1 : 1));
  const total = (k: 'kcal' | 'protein' | 'carbs' | 'fat' | 'fibre') => entries.reduce((a, e) => a + (e[k] ?? 0), 0);
  const fv = entries.reduce((a, e) => a + (e.fv ?? 0), 0) + (state.nutrition.fvExtra[date] ?? 0);
  const snacks = state.nutrition.snacks.filter((s) => s.date === date).sort((a, b) => (a.time < b.time ? -1 : 1));

  return (
    <>
      <PageHead
        title="Nutrition"
        sub="Body recomposition without aggressive dieting"
        action={
          <button className="btn small" onClick={() => setGoalsOpen(true)}>
            Goals
          </button>
        }
      />

      <div className="card" style={{ padding: 10 }}>
        <div className="row between">
          <button className="icon-btn" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">
            <Icon name="chevronLeft" />
          </button>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontWeight: 700 }}>{date === today ? 'Today' : fmtShort(date)}</div>
            <div className="xsmall muted">{fmtLong(date)}</div>
          </div>
          <button className="icon-btn" onClick={() => setDate(addDays(date, 1))} disabled={date >= today} aria-label="Next day">
            <Icon name="chevronRight" />
          </button>
        </div>
      </div>

      <section className="card" style={{ marginTop: 12 }} aria-label="Daily goals">
        <Goal label="Protein" value={total('protein')} min={g.proteinMin} max={g.proteinMax} unit="g" />
        <Goal label="Calories" value={total('kcal')} min={g.kcalMin} max={g.kcalMax} unit="kcal" note="Provisional range, adjust as your weight trend becomes clear." />
        <Goal label="Fibre" value={total('fibre')} min={g.fibre} unit="g" />
        <div className="goal">
          <div className="row between">
            <span style={{ fontWeight: 600 }}>Fruit and vegetables</span>
            <span className="num">
              <strong>{fmtNum(fv, 1)}</strong> <span className="muted">of {g.fv}+ portions</span>
            </span>
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            <button
              className="btn small"
              onClick={() =>
                update((d) => {
                  d.nutrition.fvExtra[date] = Math.max(0, (d.nutrition.fvExtra[date] ?? 0) - 1);
                })
              }
              aria-label="Remove a portion"
            >
              <Icon name="minus" />
            </button>
            <button
              className="btn small"
              onClick={() =>
                update((d) => {
                  d.nutrition.fvExtra[date] = (d.nutrition.fvExtra[date] ?? 0) + 1;
                })
              }
            >
              <Icon name="plus" /> Add a portion
            </button>
          </div>
        </div>
        <p className="xsmall faint" style={{ marginTop: 10 }}>
          Carbohydrate {fmtNum(total('carbs'))} g, fat {fmtNum(total('fat'))} g. All figures are estimates.
        </p>
      </section>

      {SLOTS.map((slot) => {
        const list = entries.filter((e) => e.meal === slot.value);
        return (
          <section key={slot.value} style={{ marginTop: 18 }} aria-labelledby={`slot-${slot.value}`}>
            <div className="group-label">
              <h2 id={`slot-${slot.value}`}>{slot.label}</h2>
              <button className="btn small ghost" onClick={() => setAdding({ entry: null, slot: slot.value })} aria-label={`Add to ${slot.label.toLowerCase()}`}>
                <Icon name="plus" /> Add
              </button>
            </div>
            {list.length === 0 ? (
              <button className="plan-item rest" onClick={() => setAdding({ entry: null, slot: slot.value })}>
                <span className="small muted">Nothing logged</span>
              </button>
            ) : (
              <div className="card" style={{ padding: '4px 14px' }}>
                <ul className="list">
                  {list.map((e) => (
                    <li key={e.id} style={{ padding: '10px 0' }}>
                      <button className="switch" onClick={() => setAdding({ entry: e, slot: e.meal })} aria-label={`Edit ${e.name}`}>
                        <span className="grow">
                          <span style={{ display: 'block', fontWeight: 600 }}>{e.name}</span>
                          <span className="small muted">
                            {e.time ? `${e.time}, ` : ''}
                            {fmtNum(e.kcal)} kcal, {fmtNum(e.protein)} g protein, {fmtNum(e.fibre)} g fibre
                          </span>
                        </span>
                        <Icon name="edit" width={16} height={16} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        );
      })}

      <section className="card" style={{ marginTop: 22 }} aria-labelledby="snack-title">
        <div className="card-title">
          <h2 id="snack-title">Snack and hunger log</h2>
          <button className="btn small" onClick={() => setSnackOpen('new')}>
            <Icon name="plus" /> Log snack
          </button>
        </div>
        <p className="small muted" style={{ marginBottom: 10 }}>
          Optional. Noticing when and why you snack can help with planning; there’s no right or wrong answer.
        </p>
        {snacks.length === 0 ? (
          <p className="small faint">Nothing logged for this day.</p>
        ) : (
          <ul className="list small">
            {snacks.map((s) => (
              <li key={s.id}>
                <button className="switch" onClick={() => setSnackOpen(s)} aria-label={`Edit snack ${s.food}`}>
                  <span className="grow">
                    <span style={{ display: 'block', fontWeight: 600 }}>
                      {s.time} {s.food}
                    </span>
                    <span className="muted">
                      Hunger {s.hunger}/10, {TRIGGERS.find((t) => t.value === s.trigger)?.label.toLowerCase()}
                      {s.note ? `. ${s.note}` : ''}
                    </span>
                  </span>
                  <Icon name="edit" width={16} height={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <SnackPatterns />
      </section>

      <section className="card" style={{ marginTop: 12 }}>
        <h2 style={{ marginBottom: 6 }}>Meal ideas</h2>
        <ul className="plain small">
          <li>Breakfast: porridge with milk, whey protein and fruit.</li>
          <li>Lunch: chicken, vegetables and potatoes or rice.</li>
          <li>Dinner: a high-protein microwave meal with extra vegetables, plus carbohydrates when you need more energy.</li>
          <li>Snacks: skyr, Greek yoghurt, fruit, nuts or a measured portion of a treat you enjoy.</li>
        </ul>
      </section>

      {adding && <FoodSheet date={date} initial={adding.entry} slot={adding.slot} onClose={() => setAdding(null)} />}
      {snackOpen && <SnackSheet date={date} initial={snackOpen === 'new' ? null : snackOpen} onClose={() => setSnackOpen(null)} />}
      {goalsOpen && <GoalsSheet onClose={() => setGoalsOpen(false)} />}
    </>
  );
}

function Goal({ label, value, min, max, unit, note }: { label: string; value: number; min: number; max?: number; unit: string; note?: string }) {
  const top = (max ?? min) * 1.25;
  const pct = Math.min(100, (value / top) * 100);
  const status = value < min ? `${fmtNum(min - value)} ${unit} to reach ${max ? 'the range' : 'the goal'}` : max && value > max ? 'Above the range' : max ? 'Within the range' : 'Goal reached';
  return (
    <div className="goal">
      <div className="row between">
        <span style={{ fontWeight: 600 }}>{label}</span>
        <span className="num">
          <strong>{fmtNum(value)}</strong>{' '}
          <span className="muted">
            {max ? `of ${fmtNum(min)}–${fmtNum(max)}` : `of ${fmtNum(min)}`} {unit}
          </span>
        </span>
      </div>
      <div className="meter" role="img" aria-label={`${label}: ${fmtNum(value)} ${unit}. ${status}`}>
        <span className="fill" style={{ width: `${pct}%` }} />
        <span className="band" style={{ left: `${(min / top) * 100}%`, width: max ? `${((max - min) / top) * 100}%` : 0 }} />
      </div>
      <div className="xsmall faint" style={{ marginTop: 6 }}>
        {status}
        {note ? `. ${note}` : ''}
      </div>
    </div>
  );
}

function FoodSheet({ date, initial, slot, onClose }: { date: string; initial: FoodEntry | null; slot: MealSlot; onClose: () => void }) {
  const { state, update } = useStore();
  const toast = useToast();
  const [e, setE] = useState<FoodEntry>(() => initial ?? { id: uid('f'), date, time: nowTime(), meal: slot, name: '', kcal: null, protein: null, carbs: null, fat: null, fibre: null, fv: 0 });
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const templates = state.nutrition.templates.filter((t) => t.meal === e.meal || e.meal === 'snack' || t.meal === 'snack');
  const applyTemplate = (t: MealTemplate) => setE({ ...e, name: t.name, kcal: t.kcal, protein: t.protein, carbs: t.carbs, fat: t.fat, fibre: t.fibre, fv: t.fv, notes: e.notes });
  return (
    <Sheet
      open
      onClose={onClose}
      title={initial ? 'Edit food' : 'Add food'}
      footer={
        <>
          {initial && (
            <button
              className="btn danger"
              onClick={() => {
                update((d) => (d.nutrition.entries = d.nutrition.entries.filter((x) => x.id !== e.id)));
                onClose();
              }}
            >
              Delete
            </button>
          )}
          <button
            className="btn primary"
            disabled={!e.name.trim()}
            onClick={() => {
              update((d) => {
                const { demo: _demo, ...clean } = e;
                void _demo;
                const i = d.nutrition.entries.findIndex((x) => x.id === e.id);
                if (i >= 0) d.nutrition.entries[i] = clean;
                else d.nutrition.entries.push(clean);
                if (saveAsTemplate) {
                  d.nutrition.templates.push({ id: uid('meal-'), name: e.name, meal: e.meal, kcal: e.kcal ?? 0, protein: e.protein ?? 0, carbs: e.carbs ?? 0, fat: e.fat ?? 0, fibre: e.fibre ?? 0, fv: e.fv, notes: e.notes });
                }
              });
              toast('Food saved');
              onClose();
            }}
          >
            Save food
          </button>
        </>
      }
    >
      <div className="stack">
        {!initial && templates.length > 0 && (
          <div>
            <span className="field-label">Quick add</span>
            <div className="chips">
              {templates.map((t) => (
                <button key={t.id} type="button" className="chip" aria-pressed={e.name === t.name} onClick={() => applyTemplate(t)}>
                  {t.name}
                </button>
              ))}
            </div>
          </div>
        )}
        <div>
          <span className="field-label">Meal</span>
          <Chips label="Meal" allowClear={false} options={SLOTS.map((s) => ({ value: s.value, label: s.label.replace('Snacks', 'Snack') }))} value={e.meal} onChange={(v) => v && setE({ ...e, meal: v })} />
        </div>
        <TextField label="Meal name" value={e.name} onChange={(v) => setE({ ...e, name: v })} placeholder="e.g. Chicken wrap" />
        <div className="grid-2">
          <NumberField label="Calories" suffix="kcal" value={e.kcal} onChange={(v) => setE({ ...e, kcal: v })} />
          <NumberField label="Protein" suffix="g" value={e.protein} onChange={(v) => setE({ ...e, protein: v })} />
          <NumberField label="Carbohydrate" suffix="g" value={e.carbs} onChange={(v) => setE({ ...e, carbs: v })} />
          <NumberField label="Fat" suffix="g" value={e.fat} onChange={(v) => setE({ ...e, fat: v })} />
          <NumberField label="Fibre" suffix="g" value={e.fibre} onChange={(v) => setE({ ...e, fibre: v })} />
          <TextField label="Time" type="time" value={e.time ?? ''} onChange={(v) => setE({ ...e, time: v })} />
        </div>
        <div>
          <span className="field-label">Fruit and vegetable portions</span>
          <Stepper value={e.fv} onChange={(v) => setE({ ...e, fv: v ?? 0 })} step={1} max={10} unit="portions" label="Fruit and vegetable portions" decimals={0} />
        </div>
        <TextField label="Notes (optional)" value={e.notes ?? ''} onChange={(v) => setE({ ...e, notes: v })} multiline />
        {!initial && <Switch checked={saveAsTemplate} onChange={setSaveAsTemplate} label="Save to quick add" />}
      </div>
    </Sheet>
  );
}

function SnackSheet({ date, initial, onClose }: { date: string; initial: SnackLogEntry | null; onClose: () => void }) {
  const { update } = useStore();
  const [s, setS] = useState<SnackLogEntry>(() => initial ?? { id: uid('sn'), date, time: nowTime(), food: '', hunger: 5, trigger: 'hunger' });
  return (
    <Sheet
      open
      onClose={onClose}
      title={initial ? 'Edit snack' : 'Log a snack'}
      footer={
        <>
          {initial && (
            <button
              className="btn danger"
              onClick={() => {
                update((d) => (d.nutrition.snacks = d.nutrition.snacks.filter((x) => x.id !== s.id)));
                onClose();
              }}
            >
              Delete
            </button>
          )}
          <button
            className="btn primary"
            disabled={!s.food.trim()}
            onClick={() => {
              update((d) => {
                const { demo: _demo, ...clean } = s;
                void _demo;
                const i = d.nutrition.snacks.findIndex((x) => x.id === s.id);
                if (i >= 0) d.nutrition.snacks[i] = clean;
                else d.nutrition.snacks.push(clean);
              });
              onClose();
            }}
          >
            Save snack
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="grid-2">
          <TextField label="Time" type="time" value={s.time} onChange={(v) => setS({ ...s, time: v })} />
          <TextField label="What you ate" value={s.food} onChange={(v) => setS({ ...s, food: v })} placeholder="e.g. Skyr" />
        </div>
        <div>
          <span className="field-label">Hunger before eating (0 not hungry – 10 very hungry)</span>
          <Chips label="Hunger" compact allowClear={false} options={Array.from({ length: 11 }, (_, i) => ({ value: i, label: String(i) }))} value={s.hunger} onChange={(v) => v !== null && setS({ ...s, hunger: v })} />
        </div>
        <div>
          <span className="field-label">What prompted it?</span>
          <Chips label="Trigger" allowClear={false} options={TRIGGERS} value={s.trigger} onChange={(v) => v && setS({ ...s, trigger: v })} />
        </div>
        <TextField label="Note (optional)" value={s.note ?? ''} onChange={(v) => setS({ ...s, note: v })} />
      </div>
    </Sheet>
  );
}

function SnackPatterns() {
  const { state } = useStore();
  const today = useToday();
  const from = addDays(today, -13);
  const recent = useMemo(() => state.nutrition.snacks.filter((s) => s.date >= from && s.date <= today), [state.nutrition.snacks, from, today]);
  if (recent.length < 3) return null;
  const counts = TRIGGERS.map((t) => ({ ...t, n: recent.filter((s) => s.trigger === t.value).length })).filter((t) => t.n > 0);
  const avgHunger = Math.round((recent.reduce((a, s) => a + s.hunger, 0) / recent.length) * 10) / 10;
  return (
    <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--line-soft)' }}>
      <p className="small" style={{ fontWeight: 600 }}>
        Last 14 days
      </p>
      <p className="small muted">
        {recent.length} snacks logged, average hunger {avgHunger}/10. Prompted by {counts.map((c) => `${c.label.toLowerCase()} (${c.n})`).join(', ')}.
      </p>
    </div>
  );
}

function GoalsSheet({ onClose }: { onClose: () => void }) {
  const { state, update } = useStore();
  const [g, setG] = useState(state.nutrition.goals);
  return (
    <Sheet
      open
      onClose={onClose}
      title="Nutrition goals"
      footer={
        <button
          className="btn primary"
          onClick={() => {
            update((d) => (d.nutrition.goals = { ...g }));
            onClose();
          }}
        >
          Save goals
        </button>
      }
    >
      <div className="stack">
        <div className="grid-2">
          <NumberField label="Protein from" suffix="g" value={g.proteinMin} onChange={(v) => setG({ ...g, proteinMin: v ?? 0 })} />
          <NumberField label="Protein to" suffix="g" value={g.proteinMax} onChange={(v) => setG({ ...g, proteinMax: v ?? 0 })} />
          <NumberField label="Calories from" suffix="kcal" value={g.kcalMin} onChange={(v) => setG({ ...g, kcalMin: v ?? 0 })} />
          <NumberField label="Calories to" suffix="kcal" value={g.kcalMax} onChange={(v) => setG({ ...g, kcalMax: v ?? 0 })} />
          <NumberField label="Fibre" suffix="g" value={g.fibre} onChange={(v) => setG({ ...g, fibre: v ?? 0 })} />
          <NumberField label="Fruit and veg" suffix="portions" value={g.fv} onChange={(v) => setG({ ...g, fv: v ?? 0 })} />
        </div>
        <Notice tone="info">The calorie range is provisional. Review it against your weekly average weight every few weeks, ideally with a professional if you have any concerns.</Notice>
      </div>
    </Sheet>
  );
}
