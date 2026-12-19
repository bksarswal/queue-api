import { z } from 'zod';

const staffStatusEnum = z.enum(['available', 'busy', 'on_break', 'inactive']);
const staffRoleEnum = z.enum(['owner', 'staff']);

export const branchParamsSchema = z.object({
  branchId: z.string().trim().min(1),
});

export const staffParamsSchema = z.object({
  staffId: z.string().trim().min(1),
});

export const staffLoginParamsSchema = z.object({
  branchId: z.string().trim().min(1),
  staffId: z.string().trim().min(1),
});

export const createStaffLoginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
});

export const listStaffQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: staffStatusEnum.optional(),
});

export const createStaffSchema = z.object({
  name: z.string().trim().min(2).max(100),
  role: staffRoleEnum.optional(),
  user_id: z.string().trim().min(1).optional(),
});

export const updateStaffSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    role: staffRoleEnum.optional(),
    status: staffStatusEnum.optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.role !== undefined ||
      data.status !== undefined,
    { message: 'At least one field must be provided' },
  );
