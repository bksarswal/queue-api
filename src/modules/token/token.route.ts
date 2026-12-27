import { Router, type Request } from 'express';
import * as TokenController from './token.controller.js';
import { authenticate, requireRole } from '../auth/auth.middleware.js';
import { requireTenant } from '../auth/tenant.middleware.js';
import { verifyOrigin } from '../auth/csrf.middleware.js';
import { createRateLimiter } from '../../shared/middleware/rate-limit.middleware.js';
import { normalizeIndianPhone } from './token.validation.js';

const TokenRouter = Router();

const liveQueueIpLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  limit: 60,
});

const joinIpLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 20,
});

const joinPhoneLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 3,
  keyGenerator: (req: Request) => {
    const raw = (req.body as { phone?: unknown } | undefined)?.phone;
    if (typeof raw === 'string' && raw.trim().length > 0) {
      return normalizeIndianPhone(raw);
    }
    return req.ip ?? 'unknown';
  },
});

const statusTokenIdLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 150,
  keyGenerator: (req: Request) =>
    String(req.params['tokenId'] ?? req.ip ?? 'unknown'),
});

const cancelTokenIdLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 10,
  keyGenerator: (req: Request) =>
    String(req.params['tokenId'] ?? req.ip ?? 'unknown'),
});

TokenRouter.get(
  '/public/branches/:branchId/live-queue',
  liveQueueIpLimiter,
  TokenController.getPublicLiveQueue,
);

TokenRouter.post(
  '/public/branches/:branchId/queue/join',
  joinIpLimiter,
  joinPhoneLimiter,
  TokenController.joinQueue,
);

TokenRouter.post(
  '/public/queue/:tokenId/status',
  statusTokenIdLimiter,
  TokenController.getPublicTokenStatus,
);

TokenRouter.post(
  '/public/queue/:tokenId/cancel',
  cancelTokenIdLimiter,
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

import { z } from 'zod';
import {
  openApiRegistry,
  SuccessResponseSchema,
  ErrorResponseSchema,
} from '../../config/openapi.js';
import {
  joinQueueBodySchema,
  publicBranchParamsSchema,
  staffBranchParamsSchema,
  staffTokenStatusBodySchema,
  tokenIdParamsSchema,
  tokenProofBodySchema,
} from './token.validation.js';

const errorJson = {
  'application/json': { schema: ErrorResponseSchema },
};

const rateLimitedResponse = {
  description: 'Rate limit exceeded',
  headers: {
    'Retry-After': {
      description: 'Seconds until rate limit resets',
      schema: { type: 'integer' as const },
    },
  },
  content: errorJson,
};

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/public/branches/{branchId}/live-queue',
  tags: ['Public Queue'],
  request: { params: publicBranchParamsSchema },
  responses: {
    200: {
      description: 'Live queue fetched',
      content: {
        'application/json': {
          schema: SuccessResponseSchema.extend({
            data: z.object({
              queue_status: z.enum(['open', 'unavailable']),
              estimated_wait_mins: z.number().nullable(),
              customers_ahead: z.number(),
              fastest_available_staff: z
                .object({ id: z.string(), name: z.string() })
                .nullable(),
              recommended_arrival_time: z.string().nullable(),
              services: z.array(
                z.object({
                  _id: z.string(),
                  name: z.string(),
                  duration_mins: z.number(),
                  price: z.number(),
                }),
              ),
            }),
          }),
        },
      },
    },
    404: { description: 'Branch not found or inactive', content: errorJson },
    429: rateLimitedResponse,
  },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/public/branches/{branchId}/queue/join',
  tags: ['Public Queue'],
  request: {
    params: publicBranchParamsSchema,
    body: { content: { 'application/json': { schema: joinQueueBodySchema } } },
  },
  responses: {
    201: {
      description: 'Joined queue',
      content: {
        'application/json': {
          schema: SuccessResponseSchema.extend({
            data: z.object({
              tokenId: z.string(),
              join_code: z.string(),
              token_number: z.string(),
              status: z.literal('waiting'),
              estimated_wait_mins: z.number().nullable(),
              recommended_arrival_time: z.string().nullable(),
              service_name: z.string(),
            }),
          }),
        },
      },
    },
    400: { description: 'Validation error', content: errorJson },
    404: { description: 'Branch or service not found', content: errorJson },
    409: { description: 'Customer already has an active token', content: errorJson },
    429: rateLimitedResponse,
  },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/public/queue/{tokenId}/status',
  tags: ['Public Queue'],
  request: {
    params: tokenIdParamsSchema,
    body: { content: { 'application/json': { schema: tokenProofBodySchema } } },
  },
  responses: {
    200: {
      description: 'Token status fetched',
      content: {
        'application/json': {
          schema: SuccessResponseSchema.extend({
            data: z.object({
              token_number: z.string(),
              status: z.string(),
              service_name: z.string(),
              estimated_wait_mins: z.number().nullable(),
              customers_ahead: z.number(),
            }),
          }),
        },
      },
    },
    400: { description: 'Validation error', content: errorJson },
    404: { description: 'Token not found or proof mismatch', content: errorJson },
    429: rateLimitedResponse,
  },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/public/queue/{tokenId}/cancel',
  tags: ['Public Queue'],
  request: {
    params: tokenIdParamsSchema,
    body: { content: { 'application/json': { schema: tokenProofBodySchema } } },
  },
  responses: {
    200: {
      description: 'Token cancelled',
      content: {
        'application/json': {
          schema: SuccessResponseSchema.extend({
            data: z.object({
              token_number: z.string(),
              status: z.literal('cancelled'),
            }),
          }),
        },
      },
    },
    400: { description: 'Validation error', content: errorJson },
    404: { description: 'Token not found or proof mismatch', content: errorJson },
    409: { description: 'Invalid queue transition', content: errorJson },
    429: rateLimitedResponse,
  },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/branches/{branchId}/queue/current',
  tags: ['Staff Queue'],
  security: [{ cookieAuth: [] }],
  request: { params: staffBranchParamsSchema },
  responses: {
    200: {
      description: 'Current queue fetched',
      content: {
        'application/json': {
          schema: SuccessResponseSchema.extend({
            data: z.array(
              z.object({
                token_number: z.string(),
                status: z.string(),
                service_name: z.string(),
                staff_id: z.string().nullable(),
                called_at: z.string().nullable(),
                started_at: z.string().nullable(),
              }),
            ),
          }),
        },
      },
    },
    401: { description: 'Unauthorized', content: errorJson },
    403: { description: 'Forbidden', content: errorJson },
    404: { description: 'Branch not found', content: errorJson },
  },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/branches/{branchId}/queue/call-next',
  tags: ['Staff Queue'],
  security: [{ cookieAuth: [] }],
  request: { params: staffBranchParamsSchema },
  responses: {
    200: {
      description: 'Next token called or null',
      content: {
        'application/json': {
          schema: SuccessResponseSchema.extend({
            data: z
              .object({
                token_number: z.string(),
                status: z.string(),
                service_name: z.string(),
                called_at: z.string().nullable(),
                started_at: z.string().nullable(),
                completed_at: z.string().nullable(),
              })
              .nullable(),
          }),
        },
      },
    },
    401: { description: 'Unauthorized', content: errorJson },
    403: { description: 'Forbidden', content: errorJson },
    404: { description: 'Branch not found', content: errorJson },
    409: { description: 'Invalid queue transition', content: errorJson },
  },
});

openApiRegistry.registerPath({
  method: 'patch',
  path: '/api/v1/queue/{tokenId}/status',
  tags: ['Staff Queue'],
  security: [{ cookieAuth: [] }],
  request: {
    params: tokenIdParamsSchema,
    body: {
      content: { 'application/json': { schema: staffTokenStatusBodySchema } },
    },
  },
  responses: {
    200: {
      description: 'Token status updated',
      content: {
        'application/json': {
          schema: SuccessResponseSchema.extend({
            data: z.object({
              token_number: z.string(),
              status: z.string(),
              service_name: z.string(),
              called_at: z.string().nullable(),
              started_at: z.string().nullable(),
              completed_at: z.string().nullable(),
            }),
          }),
        },
      },
    },
    400: { description: 'Validation error', content: errorJson },
    401: { description: 'Unauthorized', content: errorJson },
    403: { description: 'Forbidden', content: errorJson },
    404: { description: 'Token not found', content: errorJson },
    409: { description: 'Invalid queue transition', content: errorJson },
  },
});
