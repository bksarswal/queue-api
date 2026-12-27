import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../../config/env.js';

export interface CreateRateLimiterOptions {
  windowMs: number;
  limit: number;
  keyGenerator?: (req: Request) => string;
  message?: string;
  enabled?: boolean;
}

export const createRateLimiter = ({
  windowMs,
  limit,
  keyGenerator,
  message = 'Too many requests, please try again later.',
  enabled = env.NODE_ENV !== 'test',
}: CreateRateLimiterOptions): RequestHandler => {
  if (!enabled) {
    return (_req: Request, _res: Response, next: NextFunction) => {
      next();
    };
  }

  return rateLimit({
    windowMs,
    limit,
    keyGenerator,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req: Request, res: Response) => {
      res.status(429).json({
        success: false,
        message,
        code: 'RATE_LIMIT_EXCEEDED',
      });
    },
  });
};
