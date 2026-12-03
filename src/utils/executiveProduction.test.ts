import assert from 'node:assert/strict';
import test from 'node:test';
import { elapsedExecutiveFraction, executiveArea, executiveDates, summarizeExecutiveProduction, type ExecutiveGoalsResponse } from './executiveProduction';

const goals: ExecutiveGoalsResponse = { defaults: { inyeccion: 3300, banda: 3300 }, days: [
  { fecha: '2026-11-04', inyeccion: 2000, banda: 1000, version: 1, updatedAt: null },
  { fecha: '2026-11-05', inyeccion: 4000, banda: 3000, version: 1, updatedAt: null }
] };
const row = (fecha: string, area: string, produccionReal: number) => ({ fecha, area, produccionReal, hora: '10:00' });

test('keeps only Banda and Inyección, without treating unknown departments as injection', () => {
  assert.equal(executiveArea('Inyección'), 'inyeccion');
  assert.equal(executiveArea('BANDA'), 'banda');
  assert.equal(executiveArea('CALIDAD'), null);
  const summary = summarizeExecutiveProduction('2026-11-04', '2026-11-04', [row('2026-11-04', 'INYECCION', 800), row('2026-11-04', 'BANDA', 700), row('2026-11-04', 'EMBARQUE', 9000), row('2026-11-03', 'BANDA', 8000)], goals, new Date('2026-11-06T03:00:00Z'));
  assert.equal(summary.totals.inyeccion.actual, 800);
  assert.equal(summary.totals.banda.actual, 700);
  assert.equal(summary.totals.inyeccion.compliance, 40);
  assert.equal(summary.totals.banda.compliance, 70);
});

test('uses the sum of each daily goal and a weighted total, never the average of daily percentages', () => {
  const summary = summarizeExecutiveProduction('2026-11-04', '2026-11-05', [row('2026-11-04', 'INYECCION', 2000), row('2026-11-05', 'INYECCION', 1000)], goals, new Date('2026-11-06T03:00:00Z'));
  assert.equal(summary.totals.inyeccion.goal, 6000);
  assert.equal(summary.totals.inyeccion.compliance, 50);
  assert.equal(summary.totals.inyeccion.progress, 50);
  assert.equal(summary.hourly[10].inyeccion, 3000);
  assert.equal(summary.hourly[10].metaInyeccion, 6000 / 11);
  assert.equal(summary.hourly[3].metaInyeccion, 0);
});

test('includes days without scans and identifies base goals separately from saved goals', () => {
  const summary = summarizeExecutiveProduction('2026-11-03', '2026-11-05', [], goals, new Date('2026-11-06T03:00:00Z'));
  assert.equal(summary.daily.length, 3);
  assert.deepEqual(summary.daily.map(day => day.actual.inyeccion), [0, 0, 0]);
  assert.equal(summary.daily[0].goal.inyeccion, 3300);
  assert.equal(summary.daily[0].goal.version, 0);
  assert.equal(summary.daily[1].goal.version, 1);
  assert.equal(summary.totals.inyeccion.compliance, 0);
});

test('progress uses Mexico City time and the independent per-area goal at the cutoff', () => {
  const now = new Date('2026-11-05T20:30:00Z'); // 14:30 in plant = half an 11-hour day.
  const summary = summarizeExecutiveProduction('2026-11-05', '2026-11-05', [row('2026-11-05', 'INYECCION', 2000), row('2026-11-05', 'BANDA', 750)], goals, now);
  assert.equal(summary.totals.inyeccion.expected, 2000);
  assert.equal(summary.totals.inyeccion.progress, 100);
  assert.equal(summary.totals.inyeccion.compliance, 50);
  assert.equal(summary.totals.banda.expected, 1500);
  assert.equal(summary.totals.banda.progress, 50);
  assert.equal(summary.totals.banda.compliance, 25);
});

test('zero goals and pre-shift periods do not produce infinity or fictitious completion', () => {
  const zero: ExecutiveGoalsResponse = { defaults: { inyeccion: 0, banda: 0 }, days: [] };
  const summary = summarizeExecutiveProduction('2026-11-05', '2026-11-05', [row('2026-11-05', 'INYECCION', 50)], zero, new Date('2026-11-05T14:00:00Z'));
  assert.equal(summary.totals.inyeccion.progress, null);
  assert.equal(summary.totals.inyeccion.compliance, null);
  assert.equal(elapsedExecutiveFraction('2026-11-05', new Date('2026-11-05T14:00:00Z')), 0);
  assert.equal(elapsedExecutiveFraction('2026-11-06', new Date('2026-11-05T22:00:00Z')), 0);
});

test('allows more than 100% and handles midnight in plant timezone', () => {
  const summary = summarizeExecutiveProduction('2026-11-04', '2026-11-04', [row('2026-11-04', 'BANDA', 1500)], goals, new Date('2026-11-05T03:00:00Z'));
  assert.equal(summary.totals.banda.progress, 150);
  assert.equal(summary.totals.banda.compliance, 150);
  assert.deepEqual(executiveDates('2026-11-04', '2026-11-03'), []);
  assert.deepEqual(executiveDates('2026-02-28', '2026-03-01'), ['2026-02-28', '2026-03-01']);
});
