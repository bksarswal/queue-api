import { z } from 'zod';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;

export const normalizeIndianPhone = (raw: string): string => {
  const stripped = raw.replace(/[\s-]/g, '');
  if (stripped.startsWith('+91')) {
    return stripped.slice(3);
  }
  if (stripped.startsWith('0') && stripped.length === 11) {
    return stripped.slice(1);
  }
  return stripped;
};

export const publicBranchParamsSchema = z.object({
  branchId: z.string().trim().min(1),
});

export const joinQueueBodySchema = z.object({
  name: z.string().trim().min(1).max(100),
  phone: z
    .string()
    .transform((val) => normalizeIndianPhone(val))
    .pipe(z.string().regex(INDIAN_MOBILE_REGEX, 'Invalid Indian mobile number')),
  service_id: z.string().trim().regex(OBJECT_ID_REGEX, 'Invalid service_id'),
  dpdp_consent: z.literal(true),
});

export type JoinQueueBody = z.infer<typeof joinQueueBodySchema>;

export const tokenIdParamsSchema = z.object({
  tokenId: z.string().trim().min(1),
});

export const tokenProofBodySchema = z
  .object({
    phone: z
      .string()
      .trim()
      .regex(INDIAN_MOBILE_REGEX, 'Invalid Indian mobile number')
      .optional(),
    join_code: z.string().trim().min(1).max(10).optional(),
  })
  .refine((data) => Boolean(data.phone || data.join_code), {
    message: 'Either phone or join_code is required',
  });

export type TokenProofBody = z.infer<typeof tokenProofBodySchema>;

export const staffTokenStatusBodySchema = z.object({
  status: z.enum(['in_service', 'completed', 'no_show']),
});

export type StaffTokenStatus = z.infer<typeof staffTokenStatusBodySchema>['status'];

export const staffBranchParamsSchema = z.object({
  branchId: z.string().trim().regex(OBJECT_ID_REGEX, 'Invalid branchId'),
});
