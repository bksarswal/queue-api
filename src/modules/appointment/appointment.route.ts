import { Router, type Request } from 'express';
import { z } from 'zod';
import * as AppointmentController from './appointment.controller.js';
import { authenticate, requireRole } from '../auth/auth.middleware.js';
import { requireTenant } from '../auth/tenant.middleware.js';
import { verifyOrigin } from '../auth/csrf.middleware.js';
import { createRateLimiter } from '../../shared/middleware/rate-limit.middleware.js';
import { normalizeIndianPhone } from '../token/token.validation.js';
import {
  openApiRegistry,
  SuccessResponseSchema,
  ErrorResponseSchema,
} from '../../config/openapi.js';
import {
  appointmentIdParamsSchema,
  appointmentProofBodySchema,
  bookAppointmentBodySchema,
  branchParamsSchema,
  checkInParamsSchema,
  listAppointmentsQuerySchema,
} from './appointment.validation.js';

const AppointmentRouter = Router();

const bookingIpLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 20,
});

const bookingPhoneLimiter = createRateLimiter({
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

AppointmentRouter.post(
  '/public/branches/:branchId/appointments',
  bookingIpLimiter,
  bookingPhoneLimiter,
  AppointmentController.bookAppointment,
);

AppointmentRouter.post(
  '/branches/:branchId/appointments/:appointmentId/check-in',
  verifyOrigin,
  authenticate,
  requireRole('owner', 'staff'),
  requireTenant,
  AppointmentController.checkInAppointment,
);

const appointmentStatusLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 150,
  keyGenerator: (req: Request) =>
    (req.params as { appointmentId?: string }).appointmentId ?? req.ip ?? 'unknown',
});

const appointmentCancelLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 10,
  keyGenerator: (req: Request) =>
    (req.params as { appointmentId?: string }).appointmentId ?? req.ip ?? 'unknown',
});

AppointmentRouter.post(
  '/public/appointments/:appointmentId/status',
  appointmentStatusLimiter,
  AppointmentController.getPublicAppointmentStatus,
);

AppointmentRouter.post(
  '/public/appointments/:appointmentId/cancel',
  appointmentCancelLimiter,
  AppointmentController.cancelPublicAppointment,
);

AppointmentRouter.get(
  '/branches/:branchId/appointments',
  authenticate,
  requireRole('owner', 'staff'),
  requireTenant,
  AppointmentController.listBranchAppointments,
);

AppointmentRouter.post(
  '/branches/:branchId/appointments/:appointmentId/cancel',
  verifyOrigin,
  authenticate,
  requireRole('owner', 'staff'),
  requireTenant,
  AppointmentController.cancelBranchAppointment,
);

AppointmentRouter.post(
  '/branches/:branchId/appointments/:appointmentId/no-show',
  verifyOrigin,
  authenticate,
  requireRole('owner', 'staff'),
  requireTenant,
  AppointmentController.markAppointmentNoShow,
);

const errorJson = {
  'application/json': { schema: ErrorResponseSchema },
};

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/public/branches/{branchId}/appointments',
  tags: ['Public Appointments'],
  request: {
    params: branchParamsSchema,
    body: {
      content: { 'application/json': { schema: bookAppointmentBodySchema } },
    },
  },
  responses: {
    201: {
      description: 'Appointment booked',
      content: {
        'application/json': {
          schema: SuccessResponseSchema.extend({
            data: z.object({
              appointmentId: z.string(),
              booking_code: z.string(),
              slot_start: z.string(),
              status: z.literal('booked'),
            }),
          }),
        },
      },
    },
    400: { description: 'Validation error', content: errorJson },
    404: { description: 'Branch or service not found', content: errorJson },
    409: { description: 'Slot full or active token conflict', content: errorJson },
    429: { description: 'Rate limit exceeded', content: errorJson },
  },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/branches/{branchId}/appointments/{appointmentId}/check-in',
  tags: ['Appointments'],
  security: [{ cookieAuth: [] }],
  request: {
    params: checkInParamsSchema,
  },
  responses: {
    200: {
      description: 'Appointment checked in',
      content: {
        'application/json': {
          schema: SuccessResponseSchema.extend({
            data: z.object({
              appointmentId: z.string(),
              status: z.literal('checked_in'),
              token_number: z.string(),
              tokenId: z.string(),
            }),
          }),
        },
      },
    },
    401: { description: 'Unauthorized', content: errorJson },
    403: { description: 'Forbidden', content: errorJson },
    404: { description: 'Appointment not found', content: errorJson },
    409: { description: 'Invalid transition or active token conflict', content: errorJson },
  },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/public/appointments/{appointmentId}/status',
  tags: ['Public Appointments'],
  request: {
    params: appointmentIdParamsSchema,
    body: {
      content: { 'application/json': { schema: appointmentProofBodySchema } },
    },
  },
  responses: {
    200: {
      description: 'Appointment status retrieved',
      content: {
        'application/json': {
          schema: SuccessResponseSchema.extend({
            data: z.object({
              appointmentId: z.string(),
              status: z.enum(['booked', 'checked_in', 'cancelled', 'no_show']),
              slot_start: z.string(),
              service_name: z.string(),
            }),
          }),
        },
      },
    },
    400: { description: 'Validation error', content: errorJson },
    404: { description: 'Appointment not found', content: errorJson },
    429: { description: 'Rate limit exceeded', content: errorJson },
  },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/public/appointments/{appointmentId}/cancel',
  tags: ['Public Appointments'],
  request: {
    params: appointmentIdParamsSchema,
    body: {
      content: { 'application/json': { schema: appointmentProofBodySchema } },
    },
  },
  responses: {
    200: {
      description: 'Appointment cancelled',
      content: {
        'application/json': {
          schema: SuccessResponseSchema.extend({
            data: z.object({
              appointmentId: z.string(),
              status: z.literal('cancelled'),
            }),
          }),
        },
      },
    },
    400: { description: 'Validation error', content: errorJson },
    404: { description: 'Appointment not found', content: errorJson },
    409: { description: 'Appointment not cancellable', content: errorJson },
    429: { description: 'Rate limit exceeded', content: errorJson },
  },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/branches/{branchId}/appointments',
  tags: ['Appointments'],
  security: [{ cookieAuth: [] }],
  request: {
    params: branchParamsSchema,
    query: listAppointmentsQuerySchema,
  },
  responses: {
    200: {
      description: 'Appointments retrieved',
      content: {
        'application/json': {
          schema: SuccessResponseSchema.extend({
            data: z.array(
              z.object({
                appointmentId: z.string(),
                slot_start: z.string(),
                status: z.enum(['booked', 'checked_in', 'cancelled', 'no_show']),
                service_name: z.string(),
                customer_name: z.string(),
                phone_last4: z.string(),
              }),
            ),
          }),
        },
      },
    },
    400: { description: 'Validation error', content: errorJson },
    401: { description: 'Unauthorized', content: errorJson },
    403: { description: 'Forbidden', content: errorJson },
    404: { description: 'Branch not found', content: errorJson },
  },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/branches/{branchId}/appointments/{appointmentId}/cancel',
  tags: ['Appointments'],
  security: [{ cookieAuth: [] }],
  request: {
    params: checkInParamsSchema,
  },
  responses: {
    200: {
      description: 'Appointment cancelled',
      content: {
        'application/json': {
          schema: SuccessResponseSchema.extend({
            data: z.object({
              appointmentId: z.string(),
              status: z.literal('cancelled'),
            }),
          }),
        },
      },
    },
    401: { description: 'Unauthorized', content: errorJson },
    403: { description: 'Forbidden', content: errorJson },
    404: { description: 'Appointment not found', content: errorJson },
    409: { description: 'Appointment not cancellable', content: errorJson },
  },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/branches/{branchId}/appointments/{appointmentId}/no-show',
  tags: ['Appointments'],
  security: [{ cookieAuth: [] }],
  request: {
    params: checkInParamsSchema,
  },
  responses: {
    200: {
      description: 'Appointment marked no_show',
      content: {
        'application/json': {
          schema: SuccessResponseSchema.extend({
            data: z.object({
              appointmentId: z.string(),
              status: z.literal('no_show'),
            }),
          }),
        },
      },
    },
    401: { description: 'Unauthorized', content: errorJson },
    403: { description: 'Forbidden', content: errorJson },
    404: { description: 'Appointment not found', content: errorJson },
    409: { description: 'Invalid transition', content: errorJson },
  },
});

export default AppointmentRouter;
