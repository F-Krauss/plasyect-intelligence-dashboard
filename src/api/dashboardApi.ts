import type { AuditLog, Band, Batch, Client, Machine, Model, Order, QualityDefect, StageId, TenantId, Tenant, UserSession } from '../types';
import { request, backendEnabled } from './http';
import type { ExecutiveDailyGoal, ExecutiveGoalsResponse } from '../utils/executiveProduction';
export { backendEnabled } from './http';

export interface HourlyProductionRow {
  id?: string;
  tarjetaViajera?: string;
  pedido?: string;
  pedidos?: { folio: number | null; pedido: string; pares: number }[];
  lote?: string;
  area: string;
  fecha: string;
  hora: string;
  turno: string;
  metaHora: number;
  produccionReal: number;
  eficiencia: number;
  modelo: string;
  color: string;
  responsable: string;
}

export interface CalidadRow {
  fecha: string;
  turno: string;
  area: string;
  lote: string;
  modelo: string;
  color: string;
  totalInspeccionado: number;
  primeras: number;
  segundas: number;
  reproceso: number;
  merma: number;
  defecto: string;
  cantidadDefecto: number;
  porcentajeDefectivo: number;
}

export interface EjecutivoData {
  produccion: HourlyProductionRow[];
  calidad: CalidadRow[];
}

export interface MovimientoRow {
  idMovimiento: string;
  idLote: string;
  etapa: string;
  fechaEntrada: string;
  fechaSalida: string | null;
  pares: number;
  usuarioEscaneo: string;
  duracionMinutos: number;
}

export interface DailyProductionRow {
  fecha: string;
  pares: number;
  tarjetas: number;
}

export interface ModelPerformanceRow {
  id: string;
  tenantId: string;
  modeloId: string;
  modeloName: string;
  color: string;
  cliente: string;
  fecha: string;
  lotes: number;
  pedidos?: number;
  paresPorTalla?: Record<string, number>;
  paresProducidos: number;
  paresDefectuosos: number;
  paresSegundas: number;
  paresReprocesos: number;
  leadTimeHours: number;
  muestrasInyeccion?: number;
  muestrasAduana?: number;
  muestrasBanda?: number;
  tiempoInyeccionMins: number;
  tiempoEstabilizacionMins: number;
  tiempoBandaMins: number;
  entregasCumplidas: number;
  entregasTotal: number;
  entregaCumplida: boolean;
  etapaActiva: 'Inyección' | 'Estabilización' | 'Aduana' | 'Banda' | 'Almacén PT' | 'Embarque' | 'Facturación' | 'Almacén';
  estatus: 'Active' | 'Warning' | 'Critical';
}

export type DeliveryRisk = 'VENCIDO' | 'ALTO' | 'MEDIO' | 'BAJO';
export type StageSaturation = 'OPTIMO' | 'SATURADO' | 'CRITICO';

export interface WipSummary {
  activeBatches: number;
  activePairs: number;
  globalProgress: number;
}

export interface StagePipelineRow {
  stageId: StageId;
  stageName: string;
  batches: number;
  pairs: number;
  avgMinutes: number | null;
  wipPct: number;
  saturation: StageSaturation;
}

export interface OrderPipelineModel {
  key: string;
  modelo: string;
  color: string;
  oc: string | null;
  fechaAlta: string | null;
  fechaCompromiso: string | null;
  totalPares: number;
  producedPairs: number;
  shippedPairs: number;
  pairsByStage: Record<string, number>;
}

export interface OrderPipelineRow {
  id: string;
  cliente: string;
  oc: string | null;
  modelo: string | null;
  color: string | null;
  fechaAlta: string | null;
  fechaCompromiso: string | null;
  totalPares: number;
  producedPairs: number;
  shippedPairs: number;
  inProcessPairs: number;
  progress: number;
  avgTimeMin: number | null;
  dominantStage: StageId;
  risk: DeliveryRisk;
  pairsByStage: Record<StageId, number>;
  batchesCount: number;
  daysLeft: number | null;
  origin: string | null;
  discountPercentage: number | null;
  creditDays: number | null;
  notes: string | null;
  plannedPairsBySize: Record<string, number>;
  shippedPairsBySize: Record<string, number>;
  modelBreakdown?: OrderPipelineModel[];
}

export interface OrderRiskSummary {
  totalOpen: number;
  totalRisk: number;
  vencido: number;
  alto: number;
  medio: number;
  bajo: number;
  rows: OrderPipelineRow[];
}

export interface ErpOperationalResponse {
  areaStock?: Array<{ area: string; pairs: number; batches: number }>;
  meta: {
    fechaInicio: string;
    fechaFin: string;
    hasPeriodData: boolean;
    dataMaxDate: string | null;
    lastSync: string | null;
    qualityAvailable: boolean;
    source: 'big_zap_fdb';
  };
  active: {
    orders: number | null;
    batches: number | null;
    pairs: number | null;
  };
  productionHourly: HourlyProductionRow[];
  quality: CalidadRow[];
  movements: MovimientoRow[];
  models: ModelPerformanceRow[];
  catalogs: {
    clients: Array<Record<string, unknown>>;
    models: Array<Record<string, unknown>>;
    departments: Array<Record<string, unknown>>;
    lines: Array<Record<string, unknown>>;
    combinations: Array<Record<string, unknown>>;
  };
  dailyProduction: DailyProductionRow[];
  wipSummary: WipSummary;
  stagePipeline: StagePipelineRow[];
  orderRisk: OrderRiskSummary;
  orderPipeline: OrderPipelineRow[];
  // Lotes activos del piso, desde el mismo snapshot de status_depto que stagePipeline.
  // Fuente unica para que Pipeline por Lote cuadre con los agregados del Ejecutivo.
  lotePipeline: Batch[];
}

export interface BootstrapResponse {
  tenants: Tenant[];
  users: UserSession[];
  clients: Client[];
  models: Model[];
  orders: Order[];
  batches: Batch[];
  machines: Machine[];
  bands: Band[];
  defects: QualityDefect[];
  audits: AuditLog[];
  ocrDocuments?: unknown[];
}

function post<T>(path: string, payload: unknown): Promise<T> {
  return request<T>(path, { method: 'POST', body: JSON.stringify(payload) });
}

function patch<T>(path: string, payload: unknown): Promise<T> {
  return request<T>(path, { method: 'PATCH', body: JSON.stringify(payload) });
}

const ERP_OPERATIVO_CACHE_MS = 60_000;
const erpOperativoCache = new Map<string, { at: number; promise: Promise<ErpOperationalResponse> }>();

function getCachedErpOperativo(fechaInicio: string, fechaFin: string, includeOrderModels: boolean): Promise<ErpOperationalResponse> {
  const qs = new URLSearchParams({ fechaInicio, fechaFin });
  if (includeOrderModels) qs.set('includeOrderModels', '1');
  const key = qs.toString();
  const cached = erpOperativoCache.get(key);
  if (cached && Date.now() - cached.at < ERP_OPERATIVO_CACHE_MS) return cached.promise;

  const promise = request<ErpOperationalResponse>(`/api/erp/operativo?${qs}`)
    .catch(error => {
      erpOperativoCache.delete(key);
      throw error;
    });
  erpOperativoCache.set(key, { at: Date.now(), promise });
  return promise;
}

export function clearDashboardCache() { erpOperativoCache.clear(); }

export const dashboardApi = {
  projectionAreas: () => request<string[]>('/api/production/areas'),
  areaProjection: (area: string) => request<Pick<ErpOperationalResponse, 'meta' | 'productionHourly' | 'areaStock'>>(`/api/production/projection/${encodeURIComponent(area)}`),
  executiveGoals: (fechaInicio: string, fechaFin: string) => request<ExecutiveGoalsResponse>(`/api/executive/goals?${new URLSearchParams({ fechaInicio, fechaFin })}`),
  saveExecutiveGoal: (fecha: string, body: Pick<ExecutiveDailyGoal, 'inyeccion' | 'banda' | 'version' | 'areas'>) => request<ExecutiveDailyGoal>(`/api/executive/goals/${fecha}`, { method: 'PUT', body: JSON.stringify(body) }),
  bootstrap: () => request<BootstrapResponse>('/api/bootstrap'),
  createOrder: (order: Order) => post<Order>('/api/orders', order),
  updateOrderDiscount: (orderId: string, discountPercentage: number, discountAuthorized: boolean) =>
    patch<Order>(`/api/orders/${encodeURIComponent(orderId)}/discount`, { discountPercentage, discountAuthorized }),
  createBatch: (batch: Batch) => post<Batch>('/api/batches', batch),
  moveBatchStage: (batchId: string, stage: Batch['stage']) =>
    patch<Batch>(`/api/batches/${encodeURIComponent(batchId)}/stage`, { stage }),
  updateBatchStatus: (batchId: string, status: Batch['status']) =>
    patch<Batch>(`/api/batches/${encodeURIComponent(batchId)}/status`, { status }),
  archiveBatch: (batchId: string) =>
    request<Batch>(`/api/batches/${encodeURIComponent(batchId)}`, { method: 'DELETE' }),
  restoreBatch: (batchId: string) =>
    patch<Batch>(`/api/batches/${encodeURIComponent(batchId)}/restore`, {}),
  createDefect: (defect: QualityDefect) => post<QualityDefect>('/api/defects', defect),
  resolveDefect: (defectId: string) =>
    patch<QualityDefect>(`/api/defects/${encodeURIComponent(defectId)}/resolve`, {}),
  createAudit: (audit: AuditLog) => post<AuditLog>('/api/audits', audit),

  // Tarjetas viajeras reales (ERP BixApp via sync-service)
  erpTarjetas: (params: { limit?: number; status?: string; stage?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.status) qs.set('status', params.status);
    if (params.stage) qs.set('stage', params.stage);
    const suffix = qs.toString() ? `?${qs}` : '';
    return request<unknown[]>(`/api/erp/tarjetas${suffix}`);
  },
  erpTarjeta: (id: string) => request<unknown>(`/api/erp/tarjetas/${encodeURIComponent(id)}`),
  erpSyncStatus: () => request<unknown>('/api/erp/sync/status'),
  erpEjecutivo: (fechaInicio: string, fechaFin: string) => {
    const qs = new URLSearchParams({ fechaInicio, fechaFin });
    return request<EjecutivoData>(`/api/erp/ejecutivo?${qs}`);
  },
  erpOperativo: (fechaInicio: string, fechaFin: string, { includeOrderModels = false } = {}) => {
    return getCachedErpOperativo(fechaInicio, fechaFin, includeOrderModels);
  },
  erpMovimientos: (fechaInicio: string, fechaFin: string, limit = 50) => {
    const qs = new URLSearchParams({ fechaInicio, fechaFin, limit: String(limit) });
    return request<MovimientoRow[]>(`/api/erp/movimientos?${qs}`);
  },

  // Asistente IA: chat sobre el estado de planta (respuestas ancladas a datos del sistema)
  aiChat: (message: string, history: AiChatHistoryMessage[]) =>
    post<AiChatResponse>('/api/ai/chat', { message, history })
};

export interface AiChatHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiChatResponse {
  reply: string;
  generatedAt: string;
  dataDate: string | null;
}

export function sendApiMutation(task: Promise<unknown>): void {
  task.catch((error) => {
    if (backendEnabled) console.warn('Backend sync failed', error);
  });
}
