import { expect, it } from 'vitest';
import { daysLeftFromDate } from './plant-date.js';

it('keeps a commitment for today through midnight at the plant', () => {
  expect(daysLeftFromDate('2026-12-09', new Date('2026-12-10T05:59:59Z'))).toBe(0);
  expect(daysLeftFromDate('2026-12-09', new Date('2026-12-10T06:00:00Z'))).toBe(-1);
});
