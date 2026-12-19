import type { Request, Response, NextFunction } from 'express';
import { TryError } from '../../utils/error.js';

/**
 * Attaches `req.tenantId` from the authenticated JWT (`req.user.tenant_id`).
 * Never trusts `tenant_id` from request body or route params.
 */
export const requireTenant = (
  req: Request,
  _res: Response,
  next: NextFunction,
): void => {
  const tenantId = req.user?.tenant_id;
  if (!tenantId) {
    next(TryError('Tenant context missing', 401, 'UNAUTHORIZED'));
    return;
  }

  req.tenantId = tenantId;
  next();
}

/**
 * Merges `tenant_id` into a Mongoose query filter so queries are always tenant-scoped.
 */
export const scopeToTenant = <T extends Record<string, unknown>>(
  tenantId: string,
  filter: T = {} as T,
): T & { tenant_id: string } => {
  return {
    ...filter,
    tenant_id: tenantId,
  };
}
