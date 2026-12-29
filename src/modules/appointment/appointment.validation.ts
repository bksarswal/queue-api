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
