import { dateInPlantTz } from './calendar';

export type ExecutiveArea = 'inyeccion' | 'banda';
export interface ExecutiveDailyGoal {
  areas?: Partial<Record<'almacen' | 'calidad' | 'aduana' | 'almacen_pt' | 'embarque' | 'entregas' | 'salidas_tercera', number>>;
  fecha: string;
  inyeccion: number;
  banda: number;
  version: number;
  updatedAt: string | null;
}
export interface ExecutiveGoalsResponse {
  defaults: Record<ExecutiveArea, number>;
  days: ExecutiveDailyGoal[];
}
export interface ExecutiveProductionRow { fecha: string; area: string; produccionReal: number; hora: string }
export const EXECUTIVE_AREAS = ['inyeccion', 'banda'] as const;
export const EXECUTIVE_AREA_LABELS = { inyeccion: 'Inyección', banda: 'Banda' };
export const PRODUCTION_START = 9;
export const PRODUCTION_END = 20;

export function executiveArea(value: string): ExecutiveArea | null {
  const area = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  if (area === 'INYECCION') return 'inyeccion';
  if (area === 'BANDA') return 'banda';
  return null;
}
export function executiveDates(start: string, end: string): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || start > end) return [];
  const result: string[] = [];
  const cursor = new Date(`${start}T12:00:00Z`);
  const last = new Date(`${end}T12:00:00Z`);
  while (cursor <= last && result.length <= 3660) {
    result.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}
export function elapsedExecutiveFraction(fecha: string, now: Date): number {
  const today = dateInPlantTz(now);
  if (fecha < today) return 1;
  if (fecha > today) return 0;
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const hour = Number(parts.find(p => p.type === 'hour')?.value ?? 0) + Number(parts.find(p => p.type === 'minute')?.value ?? 0) / 60;
  return Math.max(0, Math.min(1, (hour - PRODUCTION_START) / (PRODUCTION_END - PRODUCTION_START)));
}
export const executivePercent = (actual: number, goal: number): number | null => goal > 0 ? Number((actual / goal * 100).toFixed(1)) : null;

export function summarizeExecutiveProduction(start: string, end: string, production: readonly ExecutiveProductionRow[], goals: ExecutiveGoalsResponse, now = new Date()) {
  const saved = new Map(goals.days.map(day => [day.fecha, day]));
  const daily = executiveDates(start, end).map(fecha => {
    const goal = saved.get(fecha) ?? { fecha, ...goals.defaults, version: 0, updatedAt: null };
    return { fecha, goal, actual: { inyeccion: 0, banda: 0 }, expected: {
      inyeccion: goal.inyeccion * elapsedExecutiveFraction(fecha, now),
      banda: goal.banda * elapsedExecutiveFraction(fecha, now)
    } };
  });
  const byDate = new Map(daily.map(day => [day.fecha, day]));
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hora: `${String(hour).padStart(2, '0')}:00`, inyeccion: 0, banda: 0, metaInyeccion: 0, metaBanda: 0 }));
  for (const row of production) {
    const area = executiveArea(row.area);
    const day = byDate.get(row.fecha);
    if (!area || !day) continue;
    day.actual[area] += row.produccionReal;
    const hour = Number(row.hora.split(':')[0]);
    if (Number.isInteger(hour) && hour >= 0 && hour < 24) hourly[hour][area] += row.produccionReal;
  }
  const totals = Object.fromEntries(EXECUTIVE_AREAS.map(area => {
    const actual = daily.reduce((sum, day) => sum + day.actual[area], 0);
    const goal = daily.reduce((sum, day) => sum + day.goal[area], 0);
    const expected = daily.reduce((sum, day) => sum + day.expected[area], 0);
    return [area, { actual, goal, expected, compliance: executivePercent(actual, goal), progress: executivePercent(actual, expected) }];
  })) as Record<ExecutiveArea, { actual: number; goal: number; expected: number; compliance: number | null; progress: number | null }>;
  for (let hour = PRODUCTION_START; hour < PRODUCTION_END; hour++) {
    hourly[hour].metaInyeccion = totals.inyeccion.goal / (PRODUCTION_END - PRODUCTION_START);
    hourly[hour].metaBanda = totals.banda.goal / (PRODUCTION_END - PRODUCTION_START);
  }
  return { daily, totals, hourly };
}
