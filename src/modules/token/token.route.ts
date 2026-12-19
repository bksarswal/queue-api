import { Router } from 'express';
import * as TokenController from './token.controller.js';

const TokenRouter = Router();

TokenRouter.get(
  '/public/branches/:branchId/live-queue',
  TokenController.getPublicLiveQueue,
);

export default TokenRouter;
