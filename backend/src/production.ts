/** BigZap keeps stock in LOTCAB.LC_STATUS and production in AVANCE.AV_GENPOR -> AV_DEPTO.
 * Credit the first qualifying exit per (programa, lote, area), including exits before
 * the reporting rule changed. This preserves the original production date on rework.
 */
export const DEPARTMENT_AREAS = [
  ['10', 'ALMACEN', 1, 500], ['15', 'INYECCION', 2, 550],
  ['20', 'CALIDAD', 3, 500], ['25', 'ADUANA', 4, 500],
  ['30', 'BANDA', 5, 620], ['35', 'BANDA', 5, 620],
  ['39', 'SALIDAS_TERCERA', 6, 500], ['40', 'EMBARQUE', 7, 500],
  ['50', 'FACTURACION', 8, 500]
] as const;

// 26 November 2026 at 00:00 in America/Mexico_City, the first full day after the incident.
const BANDA_EMBARQUE_EFFECTIVE_AT = '2026-11-26T06:00:00Z';

/** Current LOTCAB stock, without date/order filters; department 39 stays separate. */
export const AREA_STOCK_SQL = `with departments(depto, area, orden) as (
  values ${DEPARTMENT_AREAS.map(([depto, area, order]) => `('${depto}', '${area}', ${order})`).join(',')}
), stock as (
  select d.area, min(d.orden) as orden, count(l.lote)::int as batches,
    coalesce(sum(l.pares), 0)::int as pairs
  from departments d
  left join public.bigzap_lotes l on l.status_depto = d.depto and l.cancelado = false
  group by d.area
)
select area, batches, pairs from stock order by orden`;

export const SCAN_EXITS_CTE = `stage_def as (
  select * from (values ${DEPARTMENT_AREAS.map(([d,a,o,m]) => `('${d}', '${a}', ${o}::numeric, ${m})`).join(',')}) as s(depto, area, orden, meta_hora)
), production_scans as (
  select a.programa, a.lote, sd.area, sd.orden, sd.meta_hora, a.escaneado_at,
    row_number() over (partition by a.programa, a.lote, sd.area order by a.escaneado_at, a.depto) as rn
  from public.bigzap_avance a
  join stage_def sd on sd.depto = a.gen_por
  left join stage_def dest on dest.depto = a.depto
  where a.escaneado_at is not null and a.depto <> ''
    and a.depto <> a.gen_por and sd.area is distinct from dest.area
    and (sd.area <> 'BANDA' or a.escaneado_at < timestamptz '${BANDA_EMBARQUE_EFFECTIVE_AT}' or a.depto = '40')
), completed as (
  select programa, lote, area, orden, meta_hora, escaneado_at as event_at
  from production_scans where rn = 1
)`;

export interface ScanEvent { programa: number; lote: number; depto: string; gen_por: string | null; escaneado_at: string | null }
export function productionExits(events: ScanEvent[]) {
  const areaMap = new Map<string, string>(DEPARTMENT_AREAS.map(([code, area]) => [code, area]));
  const exits = new Map<string, ScanEvent & { area: string }>();
  for (const event of events) {
    const area = areaMap.get(event.gen_por ?? '');
    if (!area || !event.escaneado_at || !event.depto || areaMap.get(event.depto) === area) continue;
    if (
      area === 'BANDA' && event.depto !== '40' &&
      Date.parse(event.escaneado_at) >= Date.parse(BANDA_EMBARQUE_EFFECTIVE_AT)
    ) continue;
    const key = `${event.programa}-${event.lote}-${area}`;
    const previous = exits.get(key);
    if (!previous || event.escaneado_at < previous.escaneado_at!) exits.set(key, { ...event, area });
  }
  return [...exits.values()];
}
