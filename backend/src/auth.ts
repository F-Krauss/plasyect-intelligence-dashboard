import type { NextFunction, Request, Response } from 'express';
import type { PermissionKey } from './access-policy.js';
import type { PublicUser } from './access-store.js';
import { AccessError, AccessService } from './access-service.js';
import type { Role } from './domain.js';

declare global {
 namespace Express {
  interface Request {
    access?: { user: PublicUser; permissions: PermissionKey[]; rolePermissions: Record<Role, PermissionKey[]> };
  }
 }
}
export function requireAuth(service: AccessService) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const header = req.header('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) { res.status(401).json({ error: 'missing_token' }); return; }
    try { req.access = await service.authenticate(token); next(); }
    catch (error) { next(error); }
  };
}
export function requirePermission(...permissions: PermissionKey[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    next(permissions.some(permission => req.access?.permissions.includes(permission)) ? undefined : new AccessError(403, 'forbidden'));
  };
}
