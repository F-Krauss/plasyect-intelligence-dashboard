import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dateInPlantTz, monthStart, monthEnd } from './calendar';
import { computeWorkingHours } from './schedule';

test('calendar dates retain their day and instants use the plant timezone', () => {
  assert.equal(dateInPlantTz('2026-11-01'), '2026-11-01');
  assert.equal(dateInPlantTz('2026-11-01T03:00:00Z'), '2026-10-31');
  assert.equal(dateInPlantTz('invalid'), '');
});
test('month boundaries include the whole month and leap years', () => {
  assert.equal(monthStart('2026-11-19'), '2026-11-01');
  assert.equal(monthEnd('2026-11'), '2026-11-30');
  assert.equal(monthEnd('2024-02'), '2024-02-29');
  assert.equal(monthEnd('2026-02'), '2026-02-28');
  assert.equal(monthEnd('2026-12'), '2026-12-31');
});
const turn = (startTime: string, endTime: string) => ({ id: 't', tenantId: 'plasyect_matriz' as const, code: 'T', name: 'Turno', active: true, startTime, endTime });
test('overnight, gaps and overlapping shifts count only scheduled minutes', () => {
  assert.equal(computeWorkingHours([turn('07:00','14:59'), turn('15:00','22:59'), turn('23:00','06:59')]), 24);
  assert.equal(computeWorkingHours([turn('23:00','06:59')]), 8);
  assert.equal(computeWorkingHours([turn('07:00','10:59'), turn('15:00','18:59')]), 8);
  assert.equal(computeWorkingHours([turn('07:00','14:59'), turn('12:00','19:59')]), 13);
});
