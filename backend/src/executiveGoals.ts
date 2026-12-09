import { Router } from 'express';
import { z } from 'zod';
import { config, hasDatabaseUrl } from './config.js';
import { getPool } from './db.js';
import { requirePermission } from './auth.js';
import { PROJECTION_AREAS } from './areaProjection.js';

export const DEFAULT_EXECUTIVE_GOAL = 3300;
const isoDate = z.iso.date();
export const executiveGoalRangeSchema = z.object({ fechaInicio: isoDate, fechaFin: isoDate })
  .refine(v => v.fechaInicio <= v.fechaFin, 'El inicio debe ser anterior al fin')
  .refine(v => (Date.parse(v.fechaFin) - Date.parse(v.fechaInicio)) / 86400000 <= 3660, 'Rango máximo: 10 años');
export const executiveGoalBodySchema = z.object({
  areas: z.object({
    almacen: z.number().int().min(0).max(10000000).optional(),
    calidad: z.number().int().min(0).max(10000000).optional(),
    aduana: z.number().int().min(0).max(10000000).optional(),
    almacen_pt: z.number().int().min(0).max(10000000).optional(),
    embarque: z.number().int().min(0).max(10000000).optional(),
    entregas: z.number().int().min(0).max(10000000).optional(),
    salidas_tercera: z.number().int().min(0).max(10000000).optional()
  }).strict().optional(),
  inyeccion: z.number().int().min(0).max(10000000),
  banda: z.number().int().min(0).max(10000000),
  version: z.number().int().min(0)
}).strict();

export interface ExecutiveDailyGoal {
  areas?: z.infer<typeof executiveGoalBodySchema>['areas'];
  fecha: string;
  inyeccion: number;
  banda: number;
  version: number;
  updatedAt: string | null;
}
export interface ExecutiveGoalStore {
  list(start: string, end: string): Promise<ExecutiveDailyGoal[]>;
  save(fecha: string, body: z.infer<typeof executiveGoalBodySchema>, actor: string): Promise<ExecutiveDailyGoal | null>;
}

// A separate V3 namespace keeps these settings out of V2 and the ERP mirror.
export class PgExecutiveGoalStore implements ExecutiveGoalStore {
  constructor(private readonly pool = getPool()) {}

  async list(start: string, end: string): Promise<ExecutiveDailyGoal[]> {
    const result = await this.pool.query<ExecutiveDailyGoal>(
      `select fecha::text, inyeccion, banda, areas, version, updated_at as "updatedAt"
       from public.executive_daily_goals_v3 where tenant_id = $1 and fecha between $2::date and $3::date order by fecha`,
      [config.DEFAULT_TENANT_ID, start, end]);
    return result.rows;
  }

  async save(fecha: string, body: z.infer<typeof executiveGoalBodySchema>, actor: string): Promise<ExecutiveDailyGoal | null> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      // Compare-and-swap prevents overwriting another operator's edit.
      const result = await client.query<ExecutiveDailyGoal>(
        `insert into public.executive_daily_goals_v3 (tenant_id, fecha, inyeccion, banda, version, updated_by, areas)
         select $1, $2::date, $3, $4, 1, $5, coalesce($7::jsonb, '{}'::jsonb) where $6::int = 0
         on conflict (tenant_id, fecha) do nothing
         returning fecha::text, inyeccion, banda, areas, version, updated_at as "updatedAt"`,
        [config.DEFAULT_TENANT_ID, fecha, body.inyeccion, body.banda, actor, body.version, body.areas ? JSON.stringify(body.areas) : null]);
      let row = result.rows[0];
      if (!row && body.version > 0) {
        const updated = await client.query<ExecutiveDailyGoal>(
          `update public.executive_daily_goals_v3 set inyeccion=$3, banda=$4, areas=areas || coalesce($7::jsonb, '{}'::jsonb), version=version+1, updated_by=$5, updated_at=clock_timestamp()
           where tenant_id=$1 and fecha=$2::date and version=$6
           returning fecha::text, inyeccion, banda, areas, version, updated_at as "updatedAt"`,
          [config.DEFAULT_TENANT_ID, fecha, body.inyeccion, body.banda, actor, body.version, body.areas ? JSON.stringify(body.areas) : null]);
        row = updated.rows[0];
      }
      if (!row) { await client.query('rollback'); return null; }
      await client.query(
        `insert into public.executive_daily_goal_history_v3 (tenant_id, fecha, version, inyeccion, banda, updated_by, areas)
         values ($1,$2::date,$3,$4,$5,$6,$7::jsonb)`,
        [config.DEFAULT_TENANT_ID, fecha, row.version, row.inyeccion, row.banda, actor, JSON.stringify(row.areas ?? {})]);
      await client.query('commit');
      return row;
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally { client.release(); }
  }
}

// Mounted after requireAuth. The server, rather than the UI, enforces the write role.
export function executiveGoalRoutes(store?: ExecutiveGoalStore): Router {
  const router = Router();
  const getStore = () => store ?? (hasDatabaseUrl ? new PgExecutiveGoalStore() : null);
  router.get('/', requirePermission('produccion_area.view', 'dashboard.view', 'configuracion.manage_goals', ...PROJECTION_AREAS.map(area => `produccion_area.project_${area}` as const)), async (req, res, next) => {
    try {
      const { fechaInicio, fechaFin } = executiveGoalRangeSchema.parse(req.query);
      const source = getStore();
      if (!source) return res.status(503).json({ error: 'goals_storage_unavailable' });
      res.set('Cache-Control', 'no-store').json({
        defaults: { inyeccion: DEFAULT_EXECUTIVE_GOAL, banda: DEFAULT_EXECUTIVE_GOAL },
        days: await source.list(fechaInicio, fechaFin)
      });
    } catch (error) { next(error); }
  });
  router.put('/:fecha', requirePermission('configuracion.manage_goals'), async (req, res, next) => {
    try {
      const fecha = isoDate.parse(req.params.fecha);
      const body = executiveGoalBodySchema.parse(req.body);
      const source = getStore();
      if (!source) return res.status(503).json({ error: 'goals_storage_unavailable' });
      const saved = await source.save(fecha, body, req.access!.user.username);
      if (!saved) return res.status(409).json({ error: 'goal_changed', message: 'La meta cambió en otra sesión. Recarga las metas antes de guardar.' });
      res.json(saved);
    } catch (error) { next(error); }
  });
  return router;
}
