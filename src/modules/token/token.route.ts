import { Router } from 'express';
import * as TokenController from './token.controller.js';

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
