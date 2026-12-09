import type { ProductionAreaId, ProductionTurn } from '../types';
import { dateInPlantTz } from './calendar';

export const PRODUCTION_AREAS = {
  almacen: 'Almacén', inyeccion: 'Inyección', calidad: 'Calidad', aduana: 'Aduana',
  banda: 'Banda', almacen_pt: 'Almacén PT', embarque: 'Embarque', entregas: 'Facturación / Entregas', salidas_tercera: 'Salidas de tercera'
} satisfies Record<Exclude<ProductionAreaId, 'facturacion'>, string>;

export function productionArea(value: string): keyof typeof PRODUCTION_AREAS | null {
  const key = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, '_');
  if (key === 'facturacion') return 'entregas';
  return Object.hasOwn(PRODUCTION_AREAS, key) ? key as keyof typeof PRODUCTION_AREAS : null;
}

const minutes = (value: string) => {
  if (!/^\d{2}:\d{2}$/.test(value)) return null;
  const [h, m] = value.split(':').map(Number);
  return h < 24 && m < 60 ? h * 60 + m : null;
};

/** Calendar-day schedule, in plant time; shift end times are inclusive in Configuration. */
export function areaDaySchedule(area: ProductionAreaId, turns: readonly ProductionTurn[], now: Date) {
  const applicable = turns.filter(turn => turn.active && (!turn.areaId || turn.areaId === area));
  const scheduled = new Set<number>();
  for (const turn of applicable) {
    const start = minutes(turn.startTime), end = minutes(turn.endTime);
    if (start === null || end === null) continue;
    const duration = (end - start + 1440) % 1440 + 1;
    for (let i = 0; i < duration; i++) scheduled.add((start + i) % 1440);
  }
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const currentMinute = Number(parts.find(p => p.type === 'hour')?.value) * 60 + Number(parts.find(p => p.type === 'minute')?.value);
  const elapsedMinutes = [...scheduled].filter(minute => minute < currentMinute).length;
  const totalMinutes = scheduled.size;
  const timeLabel = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
  const ranges: string[] = [];
  const ordered = [...scheduled].sort((a, b) => a - b);
  for (let i = 0; i < ordered.length; i++) {
    const start = ordered[i];
    while (i + 1 < ordered.length && ordered[i + 1] === ordered[i] + 1) i++;
    ranges.push(`${timeLabel(start)}–${timeLabel(ordered[i] + 1)}`);
  }
  return { elapsedMinutes, totalMinutes, fraction: totalMinutes ? elapsedMinutes / totalMinutes : null, label: ranges.join(' / ') || 'Sin jornada configurada' };
}

export function areaProductionProgress(actual: number, goal: number | null, dayFraction: number | null) {
  const productionPercent = goal !== null && goal > 0 ? actual / goal * 100 : null;
  const dayPercent = dayFraction === null ? null : dayFraction * 100;
  const expected = goal !== null && goal > 0 && dayFraction !== null ? goal * dayFraction : null;
  const compliance = expected !== null && expected > 0 ? actual / expected * 100 : null;
  const points = productionPercent !== null && dayPercent !== null ? productionPercent - dayPercent : null;
  const tone = compliance === null ? 'neutral' : compliance >= 100 ? 'green' : compliance >= 80 ? 'amber' : 'red';
  return { productionPercent, dayPercent, expected, compliance, points, tone } as const;
}

export function producedToday(rows: readonly { fecha: string; area: string; produccionReal: number }[], area: ProductionAreaId, now: Date) {
  const today = dateInPlantTz(now);
  return rows.reduce((sum, row) => row.fecha === today && productionArea(row.area) === area ? sum + row.produccionReal : sum, 0);
}
