import { useEffect, useState } from 'react';
import type { AppState, CheckIn, ExerciseDef, ISODate, Prescription, SessionItem, Swelling } from '../types';
import { Badge, Chips, Notice, NumberField, Sheet, Stepper, Switch, TextField } from './ui';
import { useStore } from '../state/store';
import { itemStatus } from '../state/selectors';
import { setApproval } from '../lib/session';
import { fmtDayMonth, fmtLong, todayISO } from '../lib/dates';
import { fmtPrescription, fmtRir } from '../lib/prescription';
import { fmtSeconds } from '../lib/util';
import { SAFETY } from '../data/content';
import { useToast } from '../state/toast';

/* ------------------------------------------------------------------ */
/* Status badges for an exercise in a session                          */
/* ------------------------------------------------------------------ */

export function ItemBadges({ state, ex, item, compact }: { state: AppState; ex?: ExerciseDef; item: SessionItem; compact?: boolean }) {
  const st = itemStatus(state, ex, item);
  const out = [];
  if (item.role === 'prescribed' && !compact) {
    out.push(
      <Badge key="rx" tone="info" icon="clipboard">
        Physio-prescribed
      </Badge>,
    );
  }
  if (item.role === 'proposed') out.push(<Badge key="prop" tone="neutral">Proposed addition</Badge>);
  if (item.optional) out.push(<Badge key="opt" tone="neutral">Optional</Badge>);
  if (item.trimFirst) out.push(<Badge key="trim" tone="neutral">Trim first if short on time</Badge>);
  if (st.proposalGate) {
    out.push(
      st.proposalGate.approved ? (
        <Badge key="pg" tone="good" icon="shieldCheck">
          Approved
        </Badge>
      ) : (
        <Badge key="pg" tone="warn" icon="shield">
          Approval required
        </Badge>
      ),
    );
  }
  if (st.loadingGate) {
    out.push(
      st.loadingGate.approved ? (
        <Badge key="lg" tone="good" icon="shieldCheck">
          Progressive loading approved
        </Badge>
      ) : (
        <Badge key="lg" tone="warn" icon="shield">
          Pending physiotherapist approval for progressive loading
        </Badge>
      ),
    );
  }
  if (st.tbc) out.push(<Badge key="tbc" tone="neutral">Sets and reps to confirm with physio</Badge>);
  if (!out.length) return null;
  return <div className="badges">{out}</div>;
}

/** "3 × 5–8 each, RIR 2–3" / "3 × 30 s running, 30 s walk" */
export function prescriptionLine(p: Prescription, tracking: ExerciseDef['tracking'] | undefined): string {
  if (tracking === 'seconds') return `${p.sets} × ${fmtSeconds(p.repMax)} running${p.restMin ? `, ${fmtSeconds(p.restMin)} walk` : ''}`;
  const rir = fmtRir(p);
  const load = p.load ? `, ${p.load.charAt(0).toLowerCase()}${p.load.slice(1)}` : '';
  return `${fmtPrescription(p)}${load}${rir ? `, ${rir}` : ''}`;
}

export function prescriptionText(state: AppState, ex: ExerciseDef | undefined, item: SessionItem, p: Prescription = item.prescription): string {
  const st = itemStatus(state, ex, item);
  if (st.tbc) return `To confirm with physio (proposed ${fmtPrescription(p)})`;
  if (item.role === 'proposed' && st.locked) return `Proposed ${fmtPrescription(p)}`;
  return prescriptionLine(p, ex?.tracking);
}

/* ------------------------------------------------------------------ */
/* Approval confirmation                                               */
/* ------------------------------------------------------------------ */

export function ApprovalSheet({ approvalId, onClose }: { approvalId: string | null; onClose: () => void }) {
  const { state, update } = useStore();
  const toast = useToast();
  const a = approvalId ? state.approvals[approvalId] : undefined;
  const [note, setNote] = useState('');
  useEffect(() => setNote(a?.note ?? ''), [approvalId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!a) return null;
  const items = state.templates.flatMap((t) =>
    t.items.filter((i) => i.approvalId === a.id || state.exercises[i.exerciseId]?.approvalId === a.id).map((i) => ({ t, i })),
  );
  return (
    <Sheet
      open={!!approvalId}
      onClose={onClose}
      title={a.approved ? 'Physiotherapist approval' : 'Confirm physiotherapist approval'}
      footer={
        a.approved ? (
          <>
            <button
              className="btn"
              onClick={() => {
                update((d) => setApproval(d, a.id, true, note));
                onClose();
              }}
            >
              Save note
            </button>
            <button
              className="btn danger"
              onClick={() => {
                update((d) => setApproval(d, a.id, false, note));
                toast('Approval withdrawn');
                onClose();
              }}
            >
              Withdraw approval
            </button>
          </>
        ) : (
          <>
            <button className="btn" onClick={onClose}>
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => {
                update((d) => setApproval(d, a.id, true, note));
                toast('Approval confirmed');
                onClose();
              }}
            >
              Confirm approval
            </button>
          </>
        )
      }
    >
      <div className="stack">
        <p style={{ fontWeight: 650 }}>{a.label}</p>
        <p className="muted small">{a.detail}</p>
        {items.length > 0 && (
          <ul className="plain small">
            {items.map(({ t, i }) => (
              <li key={i.id}>
                {t.name}: {i.label ?? state.exercises[i.exerciseId]?.name}, {fmtPrescription(i.prescription)}
              </li>
            ))}
          </ul>
        )}
        {!a.approved && <Notice tone="warn">Only confirm this if your physiotherapist has agreed to it. You can withdraw approval at any time.</Notice>}
        <TextField label="What did your physiotherapist agree? (optional)" value={note} onChange={setNote} placeholder="e.g. Agreed on 8 Dec, keep to 2 sets" multiline />
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Morning check-in (body composition and recovery)                    */
/* ------------------------------------------------------------------ */

const SWELLING: { value: Swelling; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'mild', label: 'Mild' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'marked', label: 'Marked' },
];

const zeroToTen = Array.from({ length: 11 }, (_, i) => ({ value: i, label: String(i) }));

export function CheckInSheet({ open, onClose, date }: { open: boolean; onClose: () => void; date?: ISODate }) {
  const { state, update } = useStore();
  const toast = useToast();
  const [d, setD] = useState<CheckIn>({ date: date ?? todayISO() });
  useEffect(() => {
    if (!open) return;
    const day = date ?? todayISO();
    const existing = state.checkins[day];
    const lastWeight = Object.values(state.checkins)
      .filter((c) => typeof c.weightKg === 'number' && c.date < day)
      .sort((a, b) => (a.date < b.date ? 1 : -1))[0]?.weightKg;
    setD(existing ? structuredClone(existing) : { date: day, weightKg: lastWeight ?? state.profile.startWeightKg ?? null, givingWay: 0, kneeSwelling: 'none' });
  }, [open, date]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof CheckIn>(k: K, v: CheckIn[K]) => setD((x) => ({ ...x, [k]: v }));
  const needsReview = (d.givingWay ?? 0) > 0 || d.locking || d.kneeSwelling === 'moderate' || d.kneeSwelling === 'marked';

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Check-in, ${fmtLong(d.date)}`}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={() => {
              update((s) => {
                const { demo: _demo, ...rest } = d;
                void _demo;
                s.checkins[d.date] = rest;
              });
              toast('Check-in saved');
              onClose();
            }}
          >
            Save check-in
          </button>
        </>
      }
    >
      <div className="stack-lg">
        <div>
          <span className="field-label">Morning body weight</span>
          <p className="xsmall faint" style={{ margin: '-2px 0 6px' }}>
            Starts at your last recorded weight. Adjust it to this morning’s reading.
          </p>
          <Stepper value={d.weightKg ?? null} onChange={(v) => set('weightKg', v)} step={0.1} min={30} max={300} unit="kg" label="Body weight" decimals={1} />
        </div>
        <div>
          <span className="field-label">Sleep last night</span>
          <Stepper value={d.sleepH ?? null} onChange={(v) => set('sleepH', v)} step={0.25} max={16} unit="hours" label="Sleep" />
        </div>
        <div>
          <span className="field-label">Energy (1 low – 5 high)</span>
          <Chips label="Energy" options={[1, 2, 3, 4, 5].map((v) => ({ value: v, label: String(v) }))} value={d.energy ?? null} onChange={(v) => set('energy', v)} />
        </div>
        <div>
          <span className="field-label">Knee pain (0 none – 10 worst)</span>
          <Chips label="Knee pain" compact options={zeroToTen} value={d.kneePain ?? null} onChange={(v) => set('kneePain', v)} />
        </div>
        <div>
          <span className="field-label">Knee swelling</span>
          <Chips label="Knee swelling" options={SWELLING} value={d.kneeSwelling ?? null} onChange={(v) => set('kneeSwelling', v)} />
        </div>
        <div>
          <span className="field-label">Giving-way or instability episodes since last check-in</span>
          <Stepper value={d.givingWay ?? 0} onChange={(v) => set('givingWay', v ?? 0)} step={1} max={50} unit="episodes" label="Giving-way episodes" decimals={0} />
        </div>
        <Switch checked={!!d.locking} onChange={(v) => set('locking', v)} label="Knee locking" hint="The knee got stuck and would not straighten or bend" />
        {needsReview && (
          <Notice tone="alert" title="Clinical review:">
            {SAFETY.clinicalReview}
          </Notice>
        )}
        <div>
          <span className="field-label">Shoulder symptoms (0 none – 10 worst)</span>
          <Chips label="Shoulder symptoms" compact options={zeroToTen} value={d.shoulder ?? null} onChange={(v) => set('shoulder', v)} />
        </div>
        <TextField label="Shoulder notes" value={d.shoulderNote ?? ''} onChange={(v) => set('shoulderNote', v)} placeholder="Where, what it felt like, what made it change" />
        <details className="cues">
          <summary>Measurements (weekly is plenty)</summary>
          <div className="stack" style={{ marginTop: 8 }}>
            <NumberField label="Waist" suffix="cm" value={d.waistCm} onChange={(v) => set('waistCm', v)} />
            <div className="grid-2">
              <NumberField label="Left arm" suffix="cm" value={d.armLCm} onChange={(v) => set('armLCm', v)} />
              <NumberField label="Right arm" suffix="cm" value={d.armRCm} onChange={(v) => set('armRCm', v)} />
            </div>
          </div>
        </details>
        <TextField label="Notes" value={d.note ?? ''} onChange={(v) => set('note', v)} multiline />
      </div>
    </Sheet>
  );
}

export function ClinicalReminder({ flags }: { flags: { text: string; date: string }[] }) {
  if (!flags.length) return null;
  return (
    <Notice tone="alert" title="Clinical review:">
      {SAFETY.clinicalReview}
      <ul className="plain">
        {flags.slice(0, 4).map((f, i) => (
          <li key={i}>
            {f.text} ({fmtDayMonth(f.date)})
          </li>
        ))}
      </ul>
    </Notice>
  );
}
