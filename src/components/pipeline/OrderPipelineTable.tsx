import { Fragment, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import type { OrderPipelineModel } from '../../api/dashboardApi';
import { getOrderProgressScheduleMetrics, type OrderScheduleSource } from '../../utils/orderPipeline';
import { todayPlantDate } from '../../utils/calendar';
import { PaginatedTable } from '../TablePagination';
import './orderPipelineTable.css';

interface SheetRow extends OrderScheduleSource {
  oc?: string | null;
  pairsByStage: Record<string, number>;
}

interface SheetOrder extends SheetRow {
  id: string;
  cliente: string;
  status: string;
  modelBreakdown?: OrderPipelineModel[];
}

interface OrderPipelineTableProps {
  orders: SheetOrder[];
  selectedOrderId?: string;
  onSelectOrder: (id: string) => void;
}

const stages = [
  { id: 'alta_pedido', label: 'Alta', color: 'text-blue-400' },
  { id: 'almacen', label: 'Alm.', color: 'text-slate-350' },
  { id: 'inyeccion', label: 'Inye.', color: 'text-amber-400' },
  { id: 'estabilizacion', label: 'Est.', color: 'text-purple-600' },
  { id: 'aduana', label: 'Adu.', color: 'text-rose-450' },
  { id: 'banda', label: 'Bnd.', color: 'text-indigo-400' },
  { id: 'almacen_pt', label: 'Alm. PT', fullLabel: 'Almacén PT', color: 'text-sky-400' },
  { id: 'embarque', label: 'Emb.', color: 'text-emerald-400' },
  { id: 'facturacion', label: 'Fact.', color: 'text-teal-700' }
];

const metrics = [
  { label: 'Días Prog.', width: 67 },
  { label: '% Días Prod.', width: 72 },
  { label: '% Progreso', width: 78 },
  { label: 'Total Pares', width: 78 },
  { label: 'Pares Producidos', width: 92 },
  { label: 'Pares Restantes', width: 92 },
  { label: '% Restante', width: 79 }
];

const ocWidth = 90;
const stageWidth = 57;
const statusWidth = 110;
const scrollingWidth = ocWidth + metrics.reduce((sum, metric) => sum + metric.width, 0) + stages.length * stageWidth + statusWidth;
const actionClass = 'size-7 items-center justify-center rounded border border-slate-800 bg-slate-950 text-blue-400 shadow-sm hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-500';

function OrderSheetCells({ row, status, today }: { row: SheetRow; status: string; today: string }) {
  const { dateAlta, dateComp, programmedDays, productionDaysPct, progressPct, remainingPairs, remainingPct } =
    getOrderProgressScheduleMetrics(row, today);
  return (
    <>
      <td className="order-sheet-fixed order-sheet-start text-slate-450">{dateAlta}</td>
      <td className="order-sheet-fixed order-sheet-due font-semibold text-slate-300">{dateComp}</td>
      <td className="break-words text-slate-400">{row.oc || 'N/A'}</td>
      <td className="text-right text-slate-300">{programmedDays ?? 'N/A'}</td>
      <td className="text-right font-bold text-cyan-400">{productionDaysPct}%</td>
      <td className="text-right font-bold text-emerald-400">{progressPct}%</td>
      <td className="text-right font-black text-slate-100">{row.totalPares.toLocaleString()}</td>
      <td className="text-right font-black text-cyan-400">{row.producedPairs.toLocaleString()}</td>
      <td className="text-right font-black text-amber-400">{remainingPairs.toLocaleString()}</td>
      <td className="text-right font-bold text-amber-400">{remainingPct}%</td>
      {stages.map(stage => (
        <td key={stage.id} className={`text-center ${stage.color}`}>
          {(stage.id === 'facturacion' ? row.shippedPairs : row.pairsByStage[stage.id] ?? 0).toLocaleString()}
        </td>
      ))}
      <td>
        <span className="rounded-md border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-[9px] font-black uppercase text-slate-300">
          {status}
        </span>
      </td>
    </>
  );
}

function OrderSheetGrid({ orders, selectedOrderId, onSelectOrder, exporting }: OrderPipelineTableProps & { exporting: boolean }) {
  const id = useId();
  const scroller = useRef<HTMLDivElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const lastFixedHeader = useRef<HTMLTableCellElement>(null);
  const [expandedOrders, setExpandedOrders] = useState<Set<string>>(() => new Set());
  const [edges, setEdges] = useState({ left: false, right: false });
  const today = todayPlantDate();

  useEffect(() => {
    const viewport = scroller.current;
    const sheet = table.current;
    if (!viewport || !sheet) return;
    const updateEdges = () => {
      const left = viewport.scrollLeft > 1;
      const right = viewport.scrollWidth - viewport.clientWidth - viewport.scrollLeft > 1;
      setEdges(previous => previous.left === left && previous.right === right ? previous : { left, right });
    };
    const observer = new ResizeObserver(updateEdges);
    observer.observe(viewport);
    observer.observe(sheet);
    viewport.addEventListener('scroll', updateEdges, { passive: true });
    updateEdges();
    return () => {
      observer.disconnect();
      viewport.removeEventListener('scroll', updateEdges);
    };
  }, []);

  function toggleOrder(orderId: string) {
    setExpandedOrders(previous => {
      const next = new Set(previous);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  }

  function scrollColumns(direction: -1 | 1) {
    const viewport = scroller.current;
    const pinnedHeader = lastFixedHeader.current;
    if (!viewport || !pinnedHeader) return;
    const bounds = viewport.getBoundingClientRect();
    const pinnedWidth = pinnedHeader.getBoundingClientRect().right - bounds.left;
    const distance = Math.max(24, viewport.clientWidth - pinnedWidth - 24);
    viewport.scrollTo({
      left: direction < 0 ? 0 : viewport.scrollLeft + distance,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    });
  }

  const columnCount = 4 + 1 + metrics.length + stages.length + 1 + Number(!exporting);
  return (
    <div className="order-sheet min-w-0" style={{ '--order-scrolling-width': `${scrollingWidth}px` } as CSSProperties}>
      {!exporting && (
        <div className="flex h-10 items-center justify-between gap-2 border-b border-slate-800 bg-slate-950 px-3">
          <span className="border-l-2 border-blue-300 pl-2 font-mono text-[11px] text-slate-500">Columnas fijas</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button" className={`${actionClass} aria-disabled:opacity-40 ${edges.left ? 'inline-flex' : 'hidden focus:inline-flex'}`}
              aria-controls={id} aria-disabled={!edges.left} aria-label="Volver al inicio de la tabla"
              title="Volver al inicio de la tabla" onClick={() => edges.left && scrollColumns(-1)}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button" className={`${actionClass} aria-disabled:opacity-40 ${edges.right ? 'inline-flex' : 'hidden focus:inline-flex'}`}
              aria-controls={id} aria-disabled={!edges.right} aria-label="Ver más columnas a la derecha"
              title="Ver más columnas a la derecha" onClick={() => edges.right && scrollColumns(1)}
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
      <div
        id={id} ref={scroller} role="region" aria-label="Columnas de la Sábana de datos"
        tabIndex={0} className="order-sheet-scroll overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500"
        data-scrolled={edges.left || undefined}
      >
        <table
          ref={table} aria-label="Sábana de datos: Consolidación SLA de pedidos"
          className="order-sheet-table text-left font-mono text-[11px] tabular-nums"
          data-exporting={exporting || undefined}
        >
          <colgroup>
            {!exporting && <col className="order-sheet-col-toggle" />}
            <col className="order-sheet-col-client" />
            <col className="order-sheet-col-folio" />
            <col className="order-sheet-col-start" />
            <col className="order-sheet-col-due" />
            <col style={{ width: ocWidth }} />
            {metrics.map(metric => <col key={metric.label} style={{ width: metric.width }} />)}
            {stages.map(stage => <col key={stage.id} style={{ width: stageWidth }} />)}
            <col style={{ width: statusWidth }} />
          </colgroup>
          <thead className="order-sheet-head text-[10px] uppercase leading-tight tracking-wider text-slate-400">
            <tr>
              {!exporting && <th scope="col" className="order-sheet-fixed order-sheet-toggle"><span className="sr-only">Desglose</span></th>}
              <th scope="col" className="order-sheet-fixed order-sheet-client">
                Cliente
                {!exporting && <span className="mt-0.5 block font-sans font-medium normal-case tracking-normal text-blue-400">Nombre del modelo</span>}
              </th>
              <th scope="col" className="order-sheet-fixed order-sheet-folio">
                Folio Pedido
                {!exporting && <span className="mt-0.5 block font-sans font-medium normal-case tracking-normal text-blue-400">Color</span>}
              </th>
              <th scope="col" className="order-sheet-fixed order-sheet-start">Fecha Alta</th>
              <th ref={lastFixedHeader} scope="col" className="order-sheet-fixed order-sheet-due" aria-label="Fecha Compromiso">
                Fecha <span className="order-sheet-due-long">Compromiso</span><span className="order-sheet-due-short" aria-hidden="true">Comp.</span>
              </th>
              <th scope="col">Compra OC</th>
              {metrics.map(metric => <th key={metric.label} scope="col" className="text-right">{metric.label}</th>)}
              {stages.map(stage => <th key={stage.id} scope="col" aria-label={stage.fullLabel} title={stage.fullLabel} className={`text-center ${stage.color}`}>{stage.label}</th>)}
              <th scope="col">Estatus</th>
            </tr>
          </thead>
          {orders.length === 0 && (
            <tbody>
              <tr>
                <td colSpan={columnCount} className="order-sheet-empty text-xs text-slate-500">
                  <span className="sticky left-3 inline-block max-w-56 sm:max-w-none">No se encontraron pedidos con los criterios ingresados.</span>
                </td>
              </tr>
            </tbody>
          )}
          {orders.map(order => {
            const models = order.modelBreakdown ?? [];
            const expanded = !exporting && models.length > 0 && expandedOrders.has(order.id);
            const detailsId = `${id}-${order.id}`;
            return (
              <Fragment key={order.id}>
                <tbody>
                  <tr
                    className="order-sheet-parent cursor-pointer" data-highlighted={expanded || selectedOrderId === order.id || undefined}
                    onClick={() => onSelectOrder(order.id)}
                  >
                    {!exporting && (
                      <td className="order-sheet-fixed order-sheet-toggle">
                        {models.length > 0 ? (
                          <button
                            type="button" className={`${actionClass} order-sheet-expand inline-flex`}
                            aria-expanded={expanded} aria-controls={detailsId}
                            aria-label={`${expanded ? 'Contraer' : 'Expandir'} modelos de ${order.id}`}
                            onClick={event => {
                              event.stopPropagation();
                              toggleOrder(order.id);
                            }}
                          >
                            <ChevronDown className={`size-4 transition-transform motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`} aria-hidden="true" />
                          </button>
                        ) : <span title="Sin desglose por modelo disponible" aria-label="Sin desglose por modelo disponible">—</span>}
                      </td>
                    )}
                    <th scope="row" className="order-sheet-fixed order-sheet-client font-sans font-medium text-slate-350" title={order.cliente}>{order.cliente}</th>
                    <td className="order-sheet-fixed order-sheet-folio font-bold text-cyan-400">
                      {exporting ? order.id : (
                        <button
                          type="button" className="rounded-sm text-left hover:underline focus-visible:outline-2 focus-visible:outline-blue-500"
                          aria-label={`Abrir detalle de ${order.id}`}
                        >
                          {order.id}
                        </button>
                      )}
                    </td>
                    <OrderSheetCells row={order} status={order.status} today={today} />
                  </tr>
                </tbody>
                {!exporting && models.length > 0 && (
                  <tbody id={detailsId} hidden={!expanded} aria-label={`Modelos de ${order.id}`}>
                    {expanded && models.map(model => (
                      <tr key={model.key} className="order-sheet-model">
                        <td className="order-sheet-fixed order-sheet-toggle"><span className="order-sheet-branch" aria-hidden="true" /></td>
                        <th scope="row" className="order-sheet-fixed order-sheet-client font-sans font-semibold text-slate-300" title={model.modelo}>{model.modelo}</th>
                        <td className="order-sheet-fixed order-sheet-folio font-sans text-slate-400" title={model.color}>{model.color}</td>
                        <OrderSheetCells row={model} status={model.totalPares > 0 && model.shippedPairs >= model.totalPares ? 'COMPLETADO' : 'PROCESANDO'} today={today} />
                      </tr>
                    ))}
                  </tbody>
                )}
              </Fragment>
            );
          })}
        </table>
      </div>
    </div>
  );
}

export function OrderPipelineTable({ orders, selectedOrderId, onSelectOrder }: OrderPipelineTableProps) {
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-slate-800">
      <PaginatedTable data={orders} horizontalScroll={false}>
        {(pageOrders, exporting) => (
          <OrderSheetGrid orders={pageOrders} exporting={exporting} selectedOrderId={selectedOrderId} onSelectOrder={onSelectOrder} />
        )}
      </PaginatedTable>
    </div>
  );
}
