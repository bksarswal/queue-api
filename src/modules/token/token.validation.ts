import { z } from 'zod';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;

export const publicBranchParamsSchema = z.object({
  branchId: z.string().trim().min(1),
});

export const joinQueueBodySchema = z.object({
  name: z.string().trim().min(1).max(100),
  phone: z.string().trim().regex(INDIAN_MOBILE_REGEX, 'Invalid Indian mobile number'),
  service_id: z.string().trim().regex(OBJECT_ID_REGEX, 'Invalid service_id'),
  dpdp_consent: z.literal(true),
});

export type JoinQueueBody = z.infer<typeof joinQueueBodySchema>;
