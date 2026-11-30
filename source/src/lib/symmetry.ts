import type { AssessmentResult, AssessmentTest, Side } from '../types';

/**
 * Limb symmetry: involved side ÷ uninvolved side × 100.
 *
 * Symmetry is specific to the exercise and test used. It is not a standalone
 * measure of knee stability, and it is not clearance to return to sport.
 */
export function symmetryIndex(involved: number | null, uninvolved: number | null): number | null {
  if (involved === null || uninvolved === null || uninvolved <= 0 || involved < 0) return null;
  return (involved / uninvolved) * 100;
}

export interface SymmetryResult {
  value: number | null;
  reason?: string;
}

export function resultSymmetry(result: AssessmentResult, test: AssessmentTest | undefined, involvedSide: Side): SymmetryResult {
  if (!test) return { value: null, reason: 'Unknown test' };
  if (!test.symmetryMeaningful) {
    return { value: null, reason: test.caveat ?? 'A left/right ratio is not meaningful for this test.' };
  }
  const involved = involvedSide === 'L' ? result.left : result.right;
  const uninvolved = involvedSide === 'L' ? result.right : result.left;
  const value = symmetryIndex(involved, uninvolved);
  return value === null ? { value: null, reason: 'Both sides need a value above zero.' } : { value };
}

export function fmtPct(v: number | null): string {
  return v === null ? '–' : `${(Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '')}%`;
}

export function measureUnit(r: Pick<AssessmentResult, 'measure' | 'loadKg'>): string {
  return r.measure === 'max' ? 'kg' : r.loadKg ? `reps at ${r.loadKg} kg` : 'reps';
}

export const MEASURE_LABEL: Record<AssessmentResult['measure'], string> = {
  max: 'Maximum',
  endurance: 'Endurance',
};
