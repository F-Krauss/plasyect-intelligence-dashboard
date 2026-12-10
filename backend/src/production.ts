/** BigZap keeps stock in LOTCAB.LC_STATUS and production in AVANCE.AV_GENPOR -> AV_DEPTO.
 * Credit the first qualifying exit per (programa, lote, area), including exits before
 * the reporting rule changed. This preserves the original production date on rework.
 */
export const DEPARTMENT_AREAS = [
  ['10', 'ALMACEN', 1, 500], ['15', 'INYECCION', 2, 550],
  ['20', 'CALIDAD', 3, 500], ['25', 'ADUANA', 4, 500],
  ['30', 'BANDA', 5, 620], ['35', 'ALMACEN_PT', 5.5, 0],
  ['39', 'SALIDAS_TERCERA', 6, 500], ['40', 'EMBARQUE', 7, 500],
  ['50', 'FACTURACION', 8, 500]
] as const;

// Replace the temporary rule from its original start, 26 November at 00:00 plant time.
export const BANDA_PT_EFFECTIVE_AT = '2026-11-26T06:00:00Z';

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
), qualifying_exits as (
  select a.programa, a.lote, source.area, source.orden, source.meta_hora, a.escaneado_at, a.depto
  from public.bigzap_avance a
  join stage_def source on source.depto in (
    a.gen_por,
    case when a.gen_por = '35' and a.escaneado_at < timestamptz '${BANDA_PT_EFFECTIVE_AT}' then '30' end
  )
  left join stage_def dest on dest.depto = a.depto
  where a.escaneado_at is not null and a.depto <> '' and a.depto <> a.gen_por
    and case
      when source.area = 'BANDA' and a.escaneado_at < timestamptz '${BANDA_PT_EFFECTIVE_AT}'
        then a.depto not in ('30', '35')
      when source.area = 'BANDA' then a.depto in ('35', '40')
      when source.area = 'ALMACEN_PT' then a.depto = '40'
      else source.area is distinct from dest.area
    end
), production_scans as (
  select *, row_number() over (partition by programa, lote, area order by escaneado_at, depto) as rn
  from qualifying_exits
), completed as (
  select programa, lote, area, orden, meta_hora, escaneado_at as event_at
  from production_scans where rn = 1
)`;

export interface ScanEvent { programa: number; lote: number; depto: string; gen_por: string | null; escaneado_at: string | null }
export function productionExits(events: ScanEvent[]) {
  const areaMap = new Map<string, string>(DEPARTMENT_AREAS.map(([code, area]) => [code, area]));
  const exits = new Map<string, ScanEvent & { area: string }>();
  for (const event of events) {
    const scannedAt = event.escaneado_at;
    if (!scannedAt || !event.depto || event.depto === event.gen_por) continue;
    const historical = Date.parse(scannedAt) < Date.parse(BANDA_PT_EFFECTIVE_AT);
    const area = areaMap.get(event.gen_por ?? '');
    if (!area) continue;

    const credit = (completedArea: string) => {
      const key = `${event.programa}-${event.lote}-${completedArea}`;
      const previous = exits.get(key);
      if (!previous || Date.parse(scannedAt) < Date.parse(previous.escaneado_at!)) {
        exits.set(key, { ...event, area: completedArea });
      }
    };

    // Historical Banda grouped 30 and 35. Keep that history alongside PT's own 35→40 metric.
    if (historical && (area === 'BANDA' || area === 'ALMACEN_PT') && !['30', '35'].includes(event.depto)) {
      credit('BANDA');
    }
    if (area === 'BANDA') {
      if (!historical && ['35', '40'].includes(event.depto)) credit(area);
    } else if (area === 'ALMACEN_PT') {
      if (event.depto === '40') credit(area);
    } else {
      credit(area);
    }
  }
  return [...exits.values()];
}

export interface ProductionOrderShare {
  folio: number | null;
  pedido: string;
  pares: number;
}

/** Keep one production row per scan and reconcile the order detail to its physical volume. */
export function productionOrderBreakdown(total: number, orders: ProductionOrderShare[]) {
  const assigned = orders.reduce((sum, order) => sum + order.pares, 0);
  if (orders.length === 1 && assigned === 0) {
    return { pedido: orders[0].pedido, pedidos: [{ ...orders[0], pares: total }] };
  }

  const pedidos = assigned <= total ? orders.filter(order => order.pares > 0) : [];
  const unassigned = assigned <= total ? total - assigned : total;
  if (unassigned > 0 || pedidos.length === 0) {
    pedidos.push({ folio: null, pedido: 'S/Pedido', pares: unassigned });
  }
  return { pedido: pedidos.map(order => order.pedido).join(' / '), pedidos };
}
