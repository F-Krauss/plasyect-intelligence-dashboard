import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeHourlyProduction } from './hourlyProduction';

const row = (hora: string, produccionReal: number, overrides = {}) => ({
  fecha: '2026-11-04', hora, area: 'aduana', metaHora: 500, produccionReal, ...overrides
});

test('28 cards at 11:00 have a single 500-pair goal; cumulative and compliance use it', () => {
  const rows = [
    ...Array.from({ length: 28 }, (_, i) => row('11:00', i < 27 ? 12 : 0)),
    ...Array.from({ length: 32 }, (_, i) => row('17:00', i < 29 ? 12 : 0))
  ];
  const result = summarizeHourlyProduction(rows);
  assert.deepEqual(result.hourly, [
    { hour: '11:00', real: 324, target: 500, accumulatedReal: 324, accumulatedTarget: 500 },
    { hour: '17:00', real: 348, target: 500, accumulatedReal: 672, accumulatedTarget: 1000 }
  ]);
  assert.equal(result.totalReal, 672);
  assert.equal(result.totalTarget, 1000);
  assert.equal(result.compliance, 67);
});

test('20 injection cards share one 550-pair goal', () => {
  const result = summarizeHourlyProduction(Array.from({ length: 20 }, (_, i) =>
    row('17:00', i < 17 ? 12 : 0, { area: 'inyeccion', metaHora: 550 })
  ));
  assert.equal(result.totalReal, 204);
  assert.equal(result.totalTarget, 550);
  assert.equal(result.compliance, 37);
});

test('all areas and date ranges count separate area/date/hour goals and sort hours', () => {
  const result = summarizeHourlyProduction([
    row('17:00', 12), row('17:00', 12),
    row('17:00', 24, { area: 'inyeccion', metaHora: 550 }),
    row('17:00', 36, { fecha: '2026-11-05' }),
    row('09:00', 48)
  ]);
  assert.equal(result.hourly[0].hour, '09:00');
  assert.equal(result.hourly[1].target, 1550);
  assert.equal(result.totalTarget, 2050);
  assert.equal(result.totalReal, 132);
  assert.equal(result.hourly.at(-1)?.accumulatedTarget, result.totalTarget);
});

test('configured goals survive filtering without scaling down to the selected cards', () => {
  const rows = [row('11:00', 100, { metaHora: 700 }), row('11:00', 200, { metaHora: 700 })];
  assert.equal(summarizeHourlyProduction(rows).totalTarget, 700);
  assert.equal(summarizeHourlyProduction(rows.slice(1)).totalTarget, 700);
});

test('empty inputs and zero goals do not produce invalid compliance', () => {
  assert.deepEqual(summarizeHourlyProduction([]), { hourly: [], totalReal: 0, totalTarget: 0, compliance: 0 });
  assert.equal(summarizeHourlyProduction([row('11:00', 100, { metaHora: 0 })]).compliance, 0);
});

test('counts production without a target in volume but excludes it from goal compliance', () => {
  const result = summarizeHourlyProduction([
    row('16:00', 260, { area: 'banda', metaHora: 620 }),
    row('16:00', 74, { area: 'almacen_pt', metaHora: 0 })
  ]);
  assert.equal(result.totalReal, 334);
  assert.equal(result.totalTarget, 620);
  assert.equal(result.compliance, 42);
});
