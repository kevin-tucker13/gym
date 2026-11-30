import { describe, expect, it } from 'vitest';
import type { AssessmentResult } from '../types';
import { fmtPct, resultSymmetry, symmetryIndex } from './symmetry';
import { SEED_TESTS } from '../data/seed';

const test = (id: string) => SEED_TESTS.find((t) => t.id === id);
const result = (testId: string, measure: 'max' | 'endurance', left: number, right: number): AssessmentResult => ({
  id: `${testId}-${measure}`,
  date: '2026-10-01',
  testId,
  measure,
  left,
  right,
  ...(measure === 'endurance' ? { loadKg: 15 } : {}),
});

describe('limb symmetry (involved ÷ uninvolved)', () => {
  it('divides the involved side by the uninvolved side', () => {
    expect(fmtPct(resultSymmetry(result('hamstring-curl', 'max', 30, 45), test('hamstring-curl'), 'L').value)).toBe('66.7%');
    expect(fmtPct(resultSymmetry(result('hamstring-curl', 'endurance', 44, 50), test('hamstring-curl'), 'L').value)).toBe('88%');
    expect(fmtPct(resultSymmetry(result('single-leg-press', 'max', 75, 75), test('single-leg-press'), 'L').value)).toBe('100%');
    expect(fmtPct(resultSymmetry(result('single-leg-press', 'endurance', 41, 43), test('single-leg-press'), 'L').value)).toBe('95.3%');
  });

  it('does not calculate a ratio for the split squat (bilateral stance test)', () => {
    const r = resultSymmetry(result('smith-split-squat', 'max', 80, 70), test('smith-split-squat'), 'L');
    expect(r.value).toBeNull();
    expect(r.reason).toMatch(/not a true isolated leg-strength test/);
  });

  it('respects the involved side setting', () => {
    const r = resultSymmetry(result('hamstring-curl', 'max', 30, 45), test('hamstring-curl'), 'R');
    expect(r.value).toBeCloseTo(150, 1);
  });

  it('guards against missing or zero values', () => {
    expect(symmetryIndex(null, 10)).toBeNull();
    expect(symmetryIndex(10, 0)).toBeNull();
    expect(symmetryIndex(10, null)).toBeNull();
  });
});
