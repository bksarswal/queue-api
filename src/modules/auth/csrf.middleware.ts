import type { Request, Response, NextFunction } from 'express';
import { env } from '../../config/env.js';
import { TryError } from '../../utils/error.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PATCH', 'DELETE']);

const normalizeOrigin = (rawOrigin: string): string | null => {
  try {
    const trimmed = rawOrigin.trim().replace(/\/+$/, '');
    const parsed = new URL(trimmed);
    return `${parsed.protocol}//${parsed.host}`.toLowerCase();
  }
  catch
  {
    return null;
  }
}

/**
 * Verifies the `Origin` header against `env.CLIENT_URL` on state-changing requests.
 */
export const verifyOrigin = (
  req: Request,
  _res: Response,
  next: NextFunction,
): void => {
  if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const originHeader = req.headers.origin;
  if (typeof originHeader !== 'string' || !originHeader.trim()) {
    next(TryError('Missing Origin header', 403, 'FORBIDDEN'));
    return;
  }

  const normalizedRequestOrigin = normalizeOrigin(originHeader);
  const normalizedAllowedOrigin = normalizeOrigin(env.CLIENT_URL);

  if (
    !normalizedRequestOrigin ||
    !normalizedAllowedOrigin ||
    normalizedRequestOrigin !== normalizedAllowedOrigin
  ) {
    next(TryError('Invalid Origin header', 403, 'FORBIDDEN'));
    return;
  }

  next();
}
