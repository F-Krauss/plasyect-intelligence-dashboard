import { Router } from 'express';
import type { ErpService } from './erp.js';
import type { PermissionKey } from './access-policy.js';

export const PROJECTION_AREAS = ['almacen', 'inyeccion', 'calidad', 'aduana', 'banda', 'almacen_pt', 'embarque', 'entregas', 'salidas_tercera'] as const;
export function allowedProjectionAreas(permissions: readonly PermissionKey[]) {
  return PROJECTION_AREAS.filter(area => permissions.includes(`produccion_area.project_${area}`));
}
export function areaProjectionRoutes(erp: ErpService) {
  const router = Router();
  router.get('/areas', (req, res) => { res.json(allowedProjectionAreas(req.access!.permissions)); });
  router.get('/projection/:area', async (req, res, next) => {
    try {
      const area = req.params.area;
      if (!allowedProjectionAreas(req.access!.permissions).includes(area as typeof PROJECTION_AREAS[number])) return res.status(403).json({ error: 'forbidden' });
      const fecha = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      const data = await erp.getOperational(fecha, fecha);
      const key = (value: string) => value === 'FACTURACION' ? 'entregas' : value.toLowerCase();
      res.set('Cache-Control', 'no-store').json({ meta: data.meta,
        productionHourly: data.productionHourly.filter(row => key(row.area) === area),
        areaStock: data.areaStock?.filter(row => key(row.area) === area)
      });
    } catch (error) { next(error); }
  });
  return router;
}
