import { Router } from 'express';
import { authenticate, requireRole } from '../auth/auth.middleware.js';
import { verifyOrigin } from '../auth/csrf.middleware.js';
import { requireTenant } from '../auth/tenant.middleware.js';
import * as ServiceController from './service.controller.js';

const ServiceRouter = Router();

ServiceRouter.get(
  '/branches/:branchId/services',
  authenticate,
  requireRole('owner', 'staff'),
  requireTenant,
  ServiceController.listByBranch,
);

ServiceRouter.post(
  '/branches/:branchId/services',
  verifyOrigin,
  authenticate,
  requireRole('owner'),
  requireTenant,
  ServiceController.create,
);

ServiceRouter.patch(
  '/services/:serviceId',
  verifyOrigin,
  authenticate,
  requireRole('owner'),
  requireTenant,
  ServiceController.update,
);

ServiceRouter.get(
  '/public/branches/:branchId/services',
  ServiceController.listPublicByBranch,
);

export default ServiceRouter;
