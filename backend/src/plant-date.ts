import { config } from './config.js';

const plantDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: config.PLANT_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

export function daysLeftFromDate(value: unknown, now = new Date()): number | null {
  if (!value) return null;
  const due = Date.parse(`${String(value).slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(due)) return null;
  const today = Date.parse(`${plantDate.format(now)}T00:00:00Z`);
  return (due - today) / 86_400_000;
}
