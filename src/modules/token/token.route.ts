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

export default TokenRouter;
