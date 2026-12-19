import { Router } from 'express';
import { authenticate, requireRole } from '../auth/auth.middleware.js';
import { verifyOrigin } from '../auth/csrf.middleware.js';
import { requireTenant } from '../auth/tenant.middleware.js';
import * as StaffController from './staff.controller.js';

const StaffRouter = Router();

StaffRouter.get(
  '/branches/:branchId/staff',
  authenticate,
  requireRole('owner', 'staff'),
  requireTenant,
  StaffController.listByBranch,
);

StaffRouter.post(
  '/branches/:branchId/staff',
  verifyOrigin,
  authenticate,
  requireRole('owner'),
  requireTenant,
  StaffController.create,
);

StaffRouter.patch(
  '/staff/:staffId',
  verifyOrigin,
  authenticate,
  requireRole('owner', 'staff'),
  requireTenant,
  StaffController.update,
);

StaffRouter.post(
  '/branches/:branchId/staff/:staffId/login',
  verifyOrigin,
  authenticate,
  requireRole('owner'),
  requireTenant,
  StaffController.createLogin,
);

export default StaffRouter;
