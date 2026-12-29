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
  '/staff/me',
  authenticate,
  requireRole('staff'),
  requireTenant,
  StaffController.getMe,
);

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

import { z } from 'zod';
import {
  openApiRegistry as staffOpenApiRegistry,
  SuccessResponseSchema as StaffSuccessResponseSchema,
  ErrorResponseSchema as StaffErrorResponseSchema,
} from '../../config/openapi.js';
import {
  branchParamsSchema,
  createStaffSchema,
  listStaffQuerySchema,
  updateStaffSchema,
} from './staff.validation.js';

staffOpenApiRegistry.registerPath({
  method: 'patch',
  path: '/api/v1/staff/{staffId}',
  tags: ['Staff'],
  security: [{ cookieAuth: [] }],
  request: {
    params: z.object({ staffId: z.string() }),
    body: { content: { 'application/json': { schema: updateStaffSchema } } },
  },
  responses: {
    200: {
      description: 'Staff updated',
      content: {
        'application/json': {
          schema: StaffSuccessResponseSchema.extend({
            data: z.object({ _id: z.string() }),
          }),
        },
      },
    },
    400: {
      description: 'Validation error',
      content: { 'application/json': { schema: StaffErrorResponseSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: StaffErrorResponseSchema } },
    },
    403: {
      description: 'Forbidden',
      content: { 'application/json': { schema: StaffErrorResponseSchema } },
    },
    404: {
      description: 'Staff not found',
      content: { 'application/json': { schema: StaffErrorResponseSchema } },
    },
  },
});

staffOpenApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/branches/{branchId}/staff',
  tags: ['Staff'],
  security: [{ cookieAuth: [] }],
  request: {
    params: branchParamsSchema,
    query: listStaffQuerySchema,
  },
  responses: {
    200: {
      description: 'Staff list fetched',
      content: {
        'application/json': {
          schema: StaffSuccessResponseSchema.extend({
            data: z.array(z.object({ _id: z.string(), name: z.string(), status: z.string() })),
          }),
        },
      },
    },
    400: { description: 'Validation error', content: { 'application/json': { schema: StaffErrorResponseSchema } } },
    401: { description: 'Unauthorized', content: { 'application/json': { schema: StaffErrorResponseSchema } } },
    403: { description: 'Forbidden', content: { 'application/json': { schema: StaffErrorResponseSchema } } },
    404: { description: 'Branch not found', content: { 'application/json': { schema: StaffErrorResponseSchema } } },
  },
});

staffOpenApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/branches/{branchId}/staff',
  tags: ['Staff'],
  security: [{ cookieAuth: [] }],
  request: {
    params: branchParamsSchema,
    body: { content: { 'application/json': { schema: createStaffSchema } } },
  },
  responses: {
    201: {
      description: 'Staff created',
      content: {
        'application/json': {
          schema: StaffSuccessResponseSchema.extend({
            data: z.object({ _id: z.string(), name: z.string(), status: z.string() }),
          }),
        },
      },
    },
    400: { description: 'Validation error', content: { 'application/json': { schema: StaffErrorResponseSchema } } },
    401: { description: 'Unauthorized', content: { 'application/json': { schema: StaffErrorResponseSchema } } },
    403: { description: 'Forbidden', content: { 'application/json': { schema: StaffErrorResponseSchema } } },
    404: { description: 'Branch not found', content: { 'application/json': { schema: StaffErrorResponseSchema } } },
  },
});

staffOpenApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/staff/me',
  tags: ['Staff'],
  security: [{ cookieAuth: [] }],
  responses: {
    200: {
      description: 'Staff profile fetched',
      content: {
        'application/json': {
          schema: StaffSuccessResponseSchema.extend({
            data: z.object({
              staff_id: z.string(),
              branch_id: z.string(),
              status: z.string(),
            }),
          }),
        },
      },
    },
    401: { description: 'Unauthorized', content: { 'application/json': { schema: StaffErrorResponseSchema } } },
    403: { description: 'Forbidden', content: { 'application/json': { schema: StaffErrorResponseSchema } } },
  },
});
