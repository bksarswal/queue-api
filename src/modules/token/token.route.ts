import { Router, type Request } from 'express';
import * as TokenController from './token.controller.js';
import { authenticate, requireRole } from '../auth/auth.middleware.js';
import { requireTenant } from '../auth/tenant.middleware.js';
import { verifyOrigin } from '../auth/csrf.middleware.js';
import { createRateLimiter } from '../../shared/middleware/rate-limit.middleware.js';
import { normalizeIndianPhone } from './token.validation.js';

const TokenRouter = Router();

const liveQueueIpLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  limit: 60,
});

const joinIpLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 20,
});

const joinPhoneLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 3,
  keyGenerator: (req: Request) => {
    const raw = (req.body as { phone?: unknown } | undefined)?.phone;
    if (typeof raw === 'string' && raw.trim().length > 0) {
      return normalizeIndianPhone(raw);
    }
    return req.ip ?? 'unknown';
  },
});

const statusTokenIdLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 150,
  keyGenerator: (req: Request) =>
    String(req.params['tokenId'] ?? req.ip ?? 'unknown'),
});

const cancelTokenIdLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 10,
  keyGenerator: (req: Request) =>
    String(req.params['tokenId'] ?? req.ip ?? 'unknown'),
});

TokenRouter.get(
  '/public/branches/:branchId/live-queue',
  liveQueueIpLimiter,
  TokenController.getPublicLiveQueue,
);

TokenRouter.post(
  '/public/branches/:branchId/queue/join',
  joinIpLimiter,
  joinPhoneLimiter,
  TokenController.joinQueue,
);

TokenRouter.post(
  '/public/queue/:tokenId/status',
  statusTokenIdLimiter,
  TokenController.getPublicTokenStatus,
);

TokenRouter.post(
  '/public/queue/:tokenId/cancel',
  cancelTokenIdLimiter,
  TokenController.cancelPublicToken,
);

export default TokenRouter;

TokenRouter.get(
  '/branches/:branchId/queue/current',
  authenticate,
  requireRole('owner', 'staff'),
  requireTenant,
  TokenController.getBranchCurrentQueue,
);

TokenRouter.post(
  '/branches/:branchId/queue/call-next',
  verifyOrigin,
  authenticate,
  requireRole('owner', 'staff'),
  requireTenant,
  TokenController.callNextToken,
);

TokenRouter.patch(
  '/queue/:tokenId/status',
  verifyOrigin,
  authenticate,
  requireRole('owner', 'staff'),
  requireTenant,
  TokenController.updateTokenStatus,
);
