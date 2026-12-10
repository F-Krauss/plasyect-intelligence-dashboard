import { todayPlantDate } from './calendar';

export interface OrderScheduleSource {
  fechaAlta?: string | null;
  fechaCompromiso?: string | null;
  createdAt?: string;
  deliveryDate?: string;
  totalPares: number;
  producedPairs: number;
  shippedPairs: number;
}

export const dateOnlyTime = (value?: string | null): number | null => {
  if (!value) return null;
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date.getTime();
};

function daysBetween(start: string, end: string) {
  const startMs = dateOnlyTime(start);
  const endMs = dateOnlyTime(end);
  if (startMs === null || endMs === null) return null;
  return Math.max(0, Math.round((endMs - startMs) / 86_400_000));
}

export function getOrderProgressScheduleMetrics(order: OrderScheduleSource, today = todayPlantDate()) {
  const dateAlta = order.fechaAlta?.split('T')[0] || order.createdAt?.split('T')[0] || 'N/A';
  const dateComp = order.fechaCompromiso?.split('T')[0] || order.deliveryDate?.split('T')[0] || 'N/A';
  const programmedDays = daysBetween(dateAlta, dateComp);
  const elapsedDays = daysBetween(dateAlta, today);
  const productionDaysPct = elapsedDays !== null && programmedDays !== null && programmedDays > 0
    ? Math.round((elapsedDays / programmedDays) * 100)
    : 0;
  const progressPct = order.totalPares > 0 ? Math.round((order.producedPairs / order.totalPares) * 100) : 0;

  return {
    dateAlta,
    dateComp,
    programmedDays,
    elapsedDays,
    productionDaysPct,
    producedPairs: order.producedPairs,
    progressPct,
    remainingPairs: Math.max(0, order.totalPares - order.producedPairs),
    remainingPct: Math.max(0, 100 - progressPct)
  };
}
