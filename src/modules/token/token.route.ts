import { Router } from 'express';
import * as TokenController from './token.controller.js';
import { authenticate, requireRole } from '../auth/auth.middleware.js';
import { requireTenant } from '../auth/tenant.middleware.js';
import { verifyOrigin } from '../auth/csrf.middleware.js';

const TokenRouter = Router();

TokenRouter.get(
  '/public/branches/:branchId/live-queue',
  TokenController.getPublicLiveQueue,
);

TokenRouter.post(
  '/public/branches/:branchId/queue/join',
  TokenController.joinQueue,
);

TokenRouter.post(
  '/public/queue/:tokenId/status',
  TokenController.getPublicTokenStatus,
);

TokenRouter.post(
  '/public/queue/:tokenId/cancel',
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
