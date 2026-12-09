interface HourlyProductionInput {
  fecha: string;
  hora: string;
  area: string;
  metaHora: number;
  produccionReal: number;
}

/** Rows are already filtered and carry the configured goal for their area/hour. */
export function summarizeHourlyProduction(rows: ReadonlyArray<HourlyProductionInput>) {
  const segments = new Map<string, { hour: string; real: number; target: number }>();
  for (const row of rows) {
    // Lots share an area's hourly capacity; each date contributes its own goal.
    const key = `${row.fecha}|${row.hora}|${row.area}`;
    const segment = segments.get(key);
    if (segment) {
      segment.real += row.produccionReal;
    } else {
      segments.set(key, { hour: row.hora, real: row.produccionReal, target: row.metaHora });
    }
  }

  const byHour = new Map<string, { hour: string; real: number; target: number }>();
  let realWithTarget = 0;
  for (const segment of segments.values()) {
    if (segment.target > 0) realWithTarget += segment.real;
    const hour = byHour.get(segment.hour);
    if (hour) {
      hour.real += segment.real;
      hour.target += segment.target;
    } else {
      byHour.set(segment.hour, { ...segment });
    }
  }

  let totalReal = 0;
  let totalTarget = 0;
  const hourly = [...byHour.values()].sort((a, b) => a.hour.localeCompare(b.hour)).map(hour => {
    totalReal += hour.real;
    totalTarget += hour.target;
    return { ...hour, accumulatedReal: totalReal, accumulatedTarget: totalTarget };
  });

  return {
    hourly,
    totalReal,
    totalTarget,
    compliance: totalTarget > 0 ? Math.round(realWithTarget / totalTarget * 100) : 0
  };
}
