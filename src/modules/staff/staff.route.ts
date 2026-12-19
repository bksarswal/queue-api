import { Router } from 'express';
import {
  openApiRegistry,
  SuccessResponseSchema,
} from '../../config/openapi.js';
import { authenticate, requireRole } from '../auth/auth.middleware.js';
import { verifyOrigin } from '../auth/csrf.middleware.js';
import { requireTenant } from '../auth/tenant.middleware.js';
import * as StaffController from './staff.controller.js';
import {
  createStaffLoginSchema,
  staffLoginParamsSchema,
} from './staff.validation.js';

const StaffRouter = Router();

StaffRouter.get(
  '/branches/:branchId/staff',
  authenticate,
  requireRole('owner', 'staff'),
  requireTenant,
  StaffController.listByBranch,
);

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/branches/{branchId}/staff/{staffId}/login',
  operationId: 'createStaffLogin',
  summary: 'Provision a staff login with a one-time temporary password',
  tags: ['Staff'],
  request: {
    params: staffLoginParamsSchema,
    body: {
      content: {
        'application/json': {
          schema: createStaffLoginSchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Staff login created',
      content: {
        'application/json': {
          schema: SuccessResponseSchema,
        },
      },
    },
  },
});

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

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/branches/{branchId}/staff/{staffId}/login',
  operationId: 'createStaffLogin',
  summary: 'Provision a staff login with a one-time temporary password',
  tags: ['Staff'],
  request: {
    params: staffLoginParamsSchema,
    body: {
      content: {
        'application/json': {
          schema: createStaffLoginSchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Staff login created',
      content: {
        'application/json': {
          schema: SuccessResponseSchema,
        },
      },
    },
  },
});

StaffRouter.post(
  '/branches/:branchId/staff/:staffId/login',
  verifyOrigin,
  authenticate,
  requireRole('owner'),
  requireTenant,
  StaffController.createLogin,
);

export default StaffRouter;
