import { useEffect, useMemo, useState } from 'react';
import type { AppState, ExerciseDef, ProgrammePhase, SessionItem, SessionLog, SessionTemplate } from '../types';
import { todayISO } from '../lib/dates';
import { buildPlan, phaseOf } from '../lib/schedule';
import { isApproved } from '../lib/progression';
import { weekFor } from '../lib/session';
import { useStore } from './store';

/** Today's date, refreshed when the app returns to the foreground or the day changes. */
export function useToday(): string {
  const [today, setToday] = useState(todayISO());
  useEffect(() => {
    const refresh = () => setToday(todayISO());
    const id = window.setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return today;
}

export function usePlan() {
  const { state } = useStore();
  const { schedule, settings, templates } = state;
  return useMemo(() => buildPlan({ schedule, settings, templates }), [schedule, settings, templates]);
}

export function activeLog(state: AppState): SessionLog | null {
  return state.logs.find((l) => l.id === state.activeLogId && l.status === 'in-progress') ?? null;
}

export function templateOf(state: AppState, id: string): SessionTemplate | undefined {
  return state.templates.find((t) => t.id === id);
}

export function itemOf(state: AppState, templateId: string, itemId: string): SessionItem | undefined {
  return templateOf(state, templateId)?.items.find((i) => i.id === itemId);
}

/** Programme week and phase for a date (undefined outside the programme). */
export function phaseForDate(state: AppState, date: string): { week?: number; phase?: ProgrammePhase } {
  const week = weekFor(state, date);
  return { week, phase: week === undefined ? undefined : phaseOf(state, week) };
}

export interface ItemStatus {
  /** Exercise-level gate. */
  loadingGate?: { id: string; approved: boolean };
  /** Proposed exercise or proposed loading gate. */
  proposalGate?: { id: string; approved: boolean };
  locked: boolean;
  tbc: boolean;
}

export function itemStatus(state: AppState, ex: ExerciseDef | undefined, item: SessionItem): ItemStatus {
  const out: ItemStatus = { locked: false, tbc: !!item.prescription.tbc };
  if (ex?.approvalId) out.loadingGate = { id: ex.approvalId, approved: isApproved(state.approvals, ex.approvalId) };
  if (item.approvalId) out.proposalGate = { id: item.approvalId, approved: isApproved(state.approvals, item.approvalId) };
  out.locked = item.role === 'proposed' && !isApproved(state.approvals, item.approvalId);
  if (out.tbc && out.proposalGate?.approved) out.tbc = false;
  return out;
}

/** Approvals referenced by the current programme. */
export function activeApprovals(state: AppState) {
  const ids = new Set<string>();
  for (const t of state.templates)
    for (const i of t.items) {
      if (i.approvalId) ids.add(i.approvalId);
      const g = state.exercises[i.exerciseId]?.approvalId;
      if (g) ids.add(g);
    }
  return [...ids].map((id) => state.approvals[id]).filter((a): a is NonNullable<typeof a> => !!a);
}
