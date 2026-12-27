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

import { z } from 'zod';
import {
  openApiRegistry as serviceOpenApiRegistry,
  SuccessResponseSchema as ServiceSuccessResponseSchema,
  ErrorResponseSchema as ServiceErrorResponseSchema,
} from '../../config/openapi.js';
import {
  branchParamsSchema as serviceBranchParamsSchema,
  createServiceSchema,
  listServiceQuerySchema,
  serviceParamsSchema,
  updateServiceSchema,
} from './service.validation.js';

const serviceErrorJson = {
  'application/json': { schema: ServiceErrorResponseSchema },
};

serviceOpenApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/branches/{branchId}/services',
  tags: ['Services'],
  security: [{ cookieAuth: [] }],
  request: {
    params: serviceBranchParamsSchema,
    query: listServiceQuerySchema,
  },
  responses: {
    200: {
      description: 'Services list fetched',
      content: {
        'application/json': {
          schema: ServiceSuccessResponseSchema.extend({
            data: z.array(
              z.object({
                _id: z.string(),
                name: z.string(),
                duration_mins: z.number(),
                price: z.number(),
                status: z.string(),
              }),
            ),
          }),
        },
      },
    },
    400: { description: 'Validation error', content: serviceErrorJson },
    401: { description: 'Unauthorized', content: serviceErrorJson },
    403: { description: 'Forbidden', content: serviceErrorJson },
    404: { description: 'Branch not found', content: serviceErrorJson },
  },
});

serviceOpenApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/branches/{branchId}/services',
  tags: ['Services'],
  security: [{ cookieAuth: [] }],
  request: {
    params: serviceBranchParamsSchema,
    body: { content: { 'application/json': { schema: createServiceSchema } } },
  },
  responses: {
    201: {
      description: 'Service created',
      content: {
        'application/json': {
          schema: ServiceSuccessResponseSchema.extend({
            data: z.object({
              _id: z.string(),
              name: z.string(),
              duration_mins: z.number(),
              price: z.number(),
              status: z.string(),
            }),
          }),
        },
      },
    },
    400: { description: 'Validation error', content: serviceErrorJson },
    401: { description: 'Unauthorized', content: serviceErrorJson },
    403: { description: 'Forbidden', content: serviceErrorJson },
    404: { description: 'Branch not found', content: serviceErrorJson },
  },
});

serviceOpenApiRegistry.registerPath({
  method: 'patch',
  path: '/api/v1/services/{serviceId}',
  tags: ['Services'],
  security: [{ cookieAuth: [] }],
  request: {
    params: serviceParamsSchema,
    body: { content: { 'application/json': { schema: updateServiceSchema } } },
  },
  responses: {
    200: {
      description: 'Service updated',
      content: {
        'application/json': {
          schema: ServiceSuccessResponseSchema.extend({
            data: z.object({
              _id: z.string(),
              name: z.string(),
              duration_mins: z.number(),
              price: z.number(),
              status: z.string(),
            }),
          }),
        },
      },
    },
    400: { description: 'Validation error', content: serviceErrorJson },
    401: { description: 'Unauthorized', content: serviceErrorJson },
    403: { description: 'Forbidden', content: serviceErrorJson },
    404: { description: 'Service not found', content: serviceErrorJson },
  },
});

serviceOpenApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/public/branches/{branchId}/services',
  tags: ['Public Services'],
  request: {
    params: serviceBranchParamsSchema,
  },
  responses: {
    200: {
      description: 'Public active services fetched',
      content: {
        'application/json': {
          schema: ServiceSuccessResponseSchema.extend({
            data: z.array(
              z.object({
                _id: z.string(),
                name: z.string(),
                duration_mins: z.number(),
                price: z.number(),
              }),
            ),
          }),
        },
      },
    },
    400: { description: 'Validation error', content: serviceErrorJson },
    404: { description: 'Branch not found or inactive', content: serviceErrorJson },
  },
});
