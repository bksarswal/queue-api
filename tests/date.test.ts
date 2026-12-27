import { describe, it, expect } from 'vitest';
import { getAsiaKolkataDayRange } from '../src/utils/date.js';

describe('getAsiaKolkataDayRange', () => {
  it('returns dateKey 2026-12-27 for 23:59 IST on 2026-12-27', () => {
    const now = new Date('2026-12-27T18:29:00.000Z');
    const result = getAsiaKolkataDayRange(now);
    expect(result.dateKey).toBe('2026-12-27');
  });

  it('returns dateKey 2026-12-28 and exact 24h UTC range for 00:01 IST on 2026-12-28', () => {
    const now = new Date('2026-12-27T18:31:00.000Z');
    const result = getAsiaKolkataDayRange(now);
    expect(result.dateKey).toBe('2026-12-28');
    expect(result.startUtc.toISOString()).toBe('2026-12-27T18:30:00.000Z');
    expect(result.endUtc.toISOString()).toBe('2026-12-28T18:30:00.000Z');
    expect(result.endUtc.getTime() - result.startUtc.getTime()).toBe(
      24 * 60 * 60 * 1000,
    );
  });
});
