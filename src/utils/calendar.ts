export const dateInPlantTz = (value?: string | Date | null): string => {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
};

export const todayPlantDate = (): string => dateInPlantTz(new Date());
export const monthStart = (value = todayPlantDate()): string => `${value.slice(0, 7)}-01`;
export const monthEnd = (value = todayPlantDate()): string => {
  const [year, month] = value.slice(0, 7).split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
};
