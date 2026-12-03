import type { RequestHandler } from 'express';
import type { PermissionKey } from './access-policy.js';
import type { BootstrapData } from './domain.js';
import { AccessError } from './access-service.js';

const ORDER_READ: PermissionKey[] = ['dashboard.view', 'pipeline_pedido.view', 'pipeline_lote.view', 'ocr_validacion.view', 'reportes_historicos.view'];
const BATCH_READ: PermissionKey[] = ['dashboard.view', 'pipeline_lote.view', 'pipeline_pedido.view', 'produccion_area.view', 'inyeccion.view', 'banda.view', 'calidad.view', 'aduana_liberacion.view', 'embarque.view', 'modelos_productos.view', 'reportes_historicos.view', 'ocr_validacion.view'];
const OPERATIONAL_READ: PermissionKey[] = BATCH_READ.filter(key => key !== 'ocr_validacion.view');
export const protectDashboardData: RequestHandler = (req, _res, next) => {
  const path = req.path;
  const read = req.method === 'GET';
  let required: PermissionKey[] = [];
  if (path === '/bootstrap') required = [...OPERATIONAL_READ, 'catalogos.view', 'ocr_validacion.view', 'configuracion.view'];
  else if (path.startsWith('/orders')) required = read ? ORDER_READ : ['orders.manage'];
  else if (path.startsWith('/batches')) required = read ? BATCH_READ : ['batches.manage'];
  else if (path.startsWith('/defects')) required = read ? ['calidad.view', 'dashboard.view', 'reportes_historicos.view'] : ['quality.manage'];
  else if (path.startsWith('/ocr-docs')) required = read ? ['ocr_validacion.view'] : ['ocr.manage'];
  else if (path === '/audits') {
    if (!read) {
      // Stamp audit identity on the server, irrespective of client fields.
      req.body = { ...req.body, userId: req.access!.user.id, userRole: req.access!.user.roles[0], tenantId: 'plasyect_matriz', timestamp: new Date().toISOString() };
      next(); return;
    }
    required = ['reportes_historicos.view'];
  } else if (path === '/erp/operativo') required = [...OPERATIONAL_READ, 'catalogos.view'];
  else if (path === '/erp/ejecutivo' || path === '/ai/chat') required = ['dashboard.view'];
  else if (path === '/erp/movimientos') required = OPERATIONAL_READ;
  else if (path.startsWith('/erp/tarjetas')) required = BATCH_READ;
  else if (path === '/erp/sync/status') required = [...OPERATIONAL_READ, 'configuracion.view'];
  if (!required.some(permission => req.access!.permissions.includes(permission))) { next(new AccessError(403, 'forbidden')); return; }
  if (!read && path.startsWith('/orders') && (req.body?.discountAuthorized || req.body?.discountPercentage !== undefined) && !req.access!.permissions.includes('orders.authorize_discount')) {
    next(new AccessError(403, 'forbidden')); return;
  }
  next();
};
export function scopeBootstrap(data: BootstrapData, permissions: PermissionKey[]): BootstrapData {
  const any = (keys: PermissionKey[]) => keys.some(key => permissions.includes(key));
  return { ...data, users: [],
    orders: any(ORDER_READ) ? data.orders : [], batches: any(BATCH_READ) ? data.batches : [],
    clients: any([...ORDER_READ, 'catalogos.view']) ? data.clients : [],
    models: any([...BATCH_READ, 'catalogos.view']) ? data.models : [],
    machines: any(['dashboard.view', 'produccion_area.view', 'inyeccion.view']) ? data.machines : [],
    bands: any(['dashboard.view', 'produccion_area.view', 'banda.view']) ? data.bands : [],
    defects: any(['calidad.view', 'dashboard.view', 'reportes_historicos.view']) ? data.defects : [],
    audits: any(['reportes_historicos.view']) ? data.audits : [],
    ocrDocuments: any(['ocr_validacion.view']) ? data.ocrDocuments : []
  };
}
export function scopeOperational<T>(data: T, permissions: PermissionKey[]): T {
  if (!data || typeof data !== 'object') return data;
  const output = { ...data } as Record<string, unknown>;
  const any = (...keys: PermissionKey[]) => keys.some(key => permissions.includes(key));
  // Shared plant aggregates support all operational modules. Detail collections follow module access.
  if (!any('dashboard.view', 'pipeline_pedido.view', 'reportes_historicos.view')) {
    output.orderPipeline = []; output.orderRisk = { totalOpen: 0, totalRisk: 0, vencido: 0, alto: 0, medio: 0, bajo: 0, rows: [] };
  }
  if (!any(...BATCH_READ)) output.lotePipeline = [];
  if (!any('dashboard.view', 'calidad.view', 'reportes_historicos.view')) output.quality = [];
  if (!any('dashboard.view', 'modelos_productos.view', 'reportes_historicos.view')) output.models = [];
  if (!any('catalogos.view', 'modelos_productos.view')) output.catalogs = { clients: [], models: [], departments: [], lines: [], combinations: [] };
  return output as T;
}
