import { z } from 'zod';
import { normalizeIndianPhone } from '../token/token.validation.js';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;

export const branchParamsSchema = z.object({
  branchId: z.string().trim().min(1),
});

export const checkInParamsSchema = z.object({
  branchId: z.string().trim().min(1),
  appointmentId: z.string().trim().min(1),
});

export const bookAppointmentBodySchema = z.object({
  name: z.string().trim().min(1).max(100),
  phone: z
    .string()
    .transform((val) => normalizeIndianPhone(val))
    .pipe(z.string().regex(INDIAN_MOBILE_REGEX, 'Invalid Indian mobile number')),
  service_id: z.string().trim().regex(OBJECT_ID_REGEX, 'Invalid service_id'),
  slot_start: z.string().datetime({ offset: true }),
  dpdp_consent: z.literal(true),
});

export type BookAppointmentBody = z.infer<typeof bookAppointmentBodySchema>;

export const appointmentIdParamsSchema = z.object({
  appointmentId: z.string().trim().min(1),
});

export const appointmentProofBodySchema = z
  .object({
    phone: z
      .string()
      .transform((val) => normalizeIndianPhone(val))
      .pipe(z.string().regex(INDIAN_MOBILE_REGEX, 'Invalid Indian mobile number'))
      .optional(),
    booking_code: z.string().trim().min(1).optional(),
  })
  .refine(
    (data) => Boolean(data.phone) !== Boolean(data.booking_code),
    { message: 'Provide either phone or booking_code, not both' },
  );

export type AppointmentProofBody = z.infer<typeof appointmentProofBodySchema>;

export const listAppointmentsQuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format (YYYY-MM-DD)'),
});

export type ListAppointmentsQuery = z.infer<typeof listAppointmentsQuerySchema>;
