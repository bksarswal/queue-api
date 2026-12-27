import { Router } from 'express';
import { z } from 'zod';
import * as BranchController from './branch.controller.js';
import { authenticate, requireRole } from '../auth/auth.middleware.js';
import { requireTenant } from '../auth/tenant.middleware.js';
import {
  openApiRegistry,
  SuccessResponseSchema,
  ErrorResponseSchema,
} from '../../config/openapi.js';
import { branchIdParamsSchema } from './branch.validation.js';

const BranchRouter = Router();

BranchRouter.get(
  '/branches',
  authenticate,
  requireRole('owner', 'staff'),
  requireTenant,
  BranchController.listBranches,
);

BranchRouter.get(
  '/branches/:branchId/stats/today',
  authenticate,
  requireRole('owner'),
  requireTenant,
  BranchController.getTodayStats,
);

const errorJson = {
  'application/json': { schema: ErrorResponseSchema },
};

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/branches/{branchId}/stats/today',
  tags: ['Branches'],
  security: [{ cookieAuth: [] }],
  request: {
    params: branchIdParamsSchema,
  },
  responses: {
    200: {
      description: 'Today stats fetched',
      content: {
        'application/json': {
          schema: SuccessResponseSchema.extend({
            data: z.object({
              served_count: z.number(),
              no_show_count: z.number(),
              avg_wait_mins: z.number().nullable(),
              staff_summary: z.object({
                available: z.number(),
                busy: z.number(),
                on_break: z.number(),
                inactive: z.number(),
              }),
            }),
          }),
        },
      },
    },
    401: { description: 'Unauthorized', content: errorJson },
    403: { description: 'Forbidden', content: errorJson },
    404: { description: 'Branch not found', content: errorJson },
  },
});

export default BranchRouter;

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/branches',
  tags: ['Branches'],
  security: [{ cookieAuth: [] }],
  responses: {
    200: {
      description: 'Branches fetched',
      content: {
        'application/json': {
          schema: SuccessResponseSchema.extend({
            data: z.array(
              z.object({
                _id: z.string(),
                name: z.string(),
                status: z.string(),
              }),
            ),
          }),
        },
      },
    },
    401: { description: 'Unauthorized', content: errorJson },
    403: { description: 'Forbidden', content: errorJson },
  },
});
