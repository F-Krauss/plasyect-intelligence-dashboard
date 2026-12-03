import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaDaySchedule, areaProductionProgress, producedToday } from './areaProduction';
import type { ProductionTurn } from '../types';
const turn = (startTime: string, endTime: string, extra = {}): ProductionTurn => ({ id: startTime, tenantId: 'plasyect_matriz', code: 'MAÑANA', name: 'Turno', startTime, endTime, active: true, ...extra });
const noon = new Date('2026-11-05T18:00:00Z');

test('the selected mockups use the saved daily goal and six of ten scheduled hours', () => {
  const schedule = areaDaySchedule('inyeccion', [turn('06:00', '15:59')], noon);
  assert.equal(schedule.fraction, .6);
  assert.equal(schedule.elapsedMinutes, 360);
  assert.equal(schedule.totalMinutes, 600);
  assert.equal(schedule.label, '06:00–16:00');
  const injection = areaProductionProgress(7800, 12000, schedule.fraction);
  assert.equal(injection.productionPercent, 65);
  assert.equal(injection.dayPercent, 60);
  assert.equal(injection.points, 5);
  assert.equal(injection.tone, 'green');
  const banda = areaProductionProgress(4560, 8000, .6);
  assert.ok(Math.abs(banda.productionPercent! - 57) < .00001);
  assert.equal(banda.tone, 'amber');
  assert.equal(areaProductionProgress(4560, 12000, .6).tone, 'red');
});
test('zero/missing goals and a journey that has not started are not red or Infinity', () => {
  for (const goal of [null, 0]) assert.equal(areaProductionProgress(10, goal, .6).productionPercent, null);
  assert.equal(areaProductionProgress(0, 1000, 0).tone, 'neutral');
  assert.equal(areaProductionProgress(0, 1000, .5).tone, 'red');
  assert.equal(areaProductionProgress(1500, 1000, 1).productionPercent, 150);
});
test('schedule counts gaps, overlaps, night shifts and area assignments correctly', () => {
  assert.equal(areaDaySchedule('banda', [turn('06:00','09:59'), turn('08:00','11:59'), turn('14:00','15:59')], noon).totalMinutes, 480);
  assert.equal(areaDaySchedule('banda', [turn('23:00','06:59')], noon).fraction, 7 / 8);
  assert.equal(areaDaySchedule('banda', [turn('06:00','15:59', { areaId: 'inyeccion' })], noon).fraction, null);
});
test('daily output excludes other areas/dates, even with stock or earlier history', () => {
  assert.equal(producedToday([{ fecha:'2026-11-05',area:'INYECCION',produccionReal:7800 }, { fecha:'2026-11-04',area:'INYECCION',produccionReal:9000 }, { fecha:'2026-11-05',area:'BANDA',produccionReal:4560 }], 'inyeccion', noon), 7800);
});
