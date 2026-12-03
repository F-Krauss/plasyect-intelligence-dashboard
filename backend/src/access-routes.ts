import { Router } from 'express';
import { z, ZodError } from 'zod';
import { requireAuth } from './auth.js';
import { ROLES } from './access-policy.js';
import { AccessError, AccessService, createUserSchema, loginSchema, rolePermissionsSchema, updateUserSchema } from './access-service.js';

export function createAccessRoutes(service: AccessService) {
  const router = Router();
  const attempts = new Map<string, { count: number; until: number }>();
  router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  router.post('/auth/login', async (req, res, next) => {
    try {
      const body = loginSchema.parse(req.body);
      const now = Date.now();
      for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key);
      const key = req.ip || 'unknown';
      const attempt = attempts.get(key) ?? { count: 0, until: now + 60_000 };
      if (++attempt.count > 30) { res.setHeader('Retry-After', Math.ceil((attempt.until - now) / 1000)); throw new AccessError(429, 'too_many_attempts'); }
      attempts.set(key, attempt);
      res.json(await service.login(body.username, body.password));
    } catch (error) { next(error); }
  });
  router.use(['/auth', '/admin'], requireAuth(service));
  router.get('/auth/me', (req, res) => { res.json(req.access); });
  router.post('/auth/logout', async (req, res, next) => {
    try { await service.logout(req.access!.user.id); res.json({ ok: true }); } catch (error) { next(error); }
  });
  router.get('/admin/users', async (req, res, next) => {
    try { res.json(await service.listUsers(req.access!.user.id)); } catch (error) { next(error); }
  });
  router.post('/admin/users', async (req, res, next) => {
    try { res.status(201).json(await service.createUser(req.access!.user.id, createUserSchema.parse(req.body))); } catch (error) { next(error); }
  });
  router.patch('/admin/users/:id', async (req, res, next) => {
    try { res.json(await service.updateUser(req.access!.user.id, z.string().uuid().parse(req.params.id), updateUserSchema.parse(req.body))); } catch (error) { next(error); }
  });
  router.patch('/admin/roles/:role', async (req, res, next) => {
    try { res.json(await service.updateRole(req.access!.user.id, z.enum(ROLES).parse(req.params.role), rolePermissionsSchema.parse(req.body).permissions)); } catch (error) { next(error); }
  });
  return router;
}
export const accessErrorHandler: import('express').ErrorRequestHandler = (error, _req, res, next) => {
  if (error instanceof AccessError) { res.status(error.status).json({ error: error.code }); return; }
  if (error instanceof ZodError) { res.status(400).json({ error: 'validation_error', issues: error.issues.map(({ path, message }) => ({ path, message })) }); return; }
  next(error);
};
