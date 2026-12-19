import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { ACCESS_TOKEN_COOKIE, parseCookies } from '../../utils/cookies.js';
import { TryError } from '../../utils/error.js';
import type { AuthUser, UserRole } from './auth.types.js';

interface JwtPayload {
  userId?: unknown;
  tenant_id?: unknown;
  role?: unknown;
  must_change_password?: unknown;
}

const PASSWORD_CHANGE_ALLOWLIST = new Set([
  'POST /api/v1/auth/change-password',
  'POST /api/v1/auth/logout',
]);

const VALID_ROLES: ReadonlySet<string> = new Set<UserRole>([
  'customer',
  'staff',
  'owner',
  'admin',
]);

/**
 * Verifies the `access_token` httpOnly cookie and attaches `req.user`.
 */
export const authenticate = (
  req: Request,
  _res: Response,
  next: NextFunction,
): void => {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[ACCESS_TOKEN_COOKIE];
  if (!token) {
    next(TryError('Authentication required', 401, 'UNAUTHORIZED'));
    return;
  }

  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
    }) as JwtPayload;

    if (
      typeof decoded.userId !== 'string' ||
      typeof decoded.tenant_id !== 'string' ||
      typeof decoded.role !== 'string' ||
      !VALID_ROLES.has(decoded.role)
    ) {
      next(TryError('Invalid token payload', 401, 'UNAUTHORIZED'));
      return;
    }

    const mustChangePassword = decoded.must_change_password === true;
    const user: AuthUser = {
      userId: decoded.userId,
      tenant_id: decoded.tenant_id,
      role: decoded.role as UserRole,
      must_change_password: mustChangePassword,
    };

    req.user = user;

    if (mustChangePassword) {
      const routeKey = `${req.method.toUpperCase()} ${req.originalUrl.split('?')[0]}`;
      if (!PASSWORD_CHANGE_ALLOWLIST.has(routeKey)) {
        next(
          TryError(
            'Password change required before accessing this resource',
            403,
            'PASSWORD_CHANGE_REQUIRED',
          ),
        );
        return;
      }
    }

    next();
  }
  catch
  {
    next(TryError('Invalid or expired token', 401, 'UNAUTHORIZED'));
  }
}

/**
 * Enforces that `req.user.role` is one of the allowed QueueOS roles.
 */
export const requireRole = (...allowedRoles: UserRole[]) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(TryError('Authentication required', 401, 'UNAUTHORIZED'));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(TryError('Insufficient permissions', 403, 'FORBIDDEN'));
      return;
    }

    next();
  };
}
