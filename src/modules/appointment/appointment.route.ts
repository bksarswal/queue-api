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
  bookAppointmentBodySchema,
  branchParamsSchema,
  checkInParamsSchema,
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

export default AppointmentRouter;
