import { z } from 'zod';

const serviceStatusEnum = z.enum(['active', 'inactive']);

export const branchParamsSchema = z.object({
  branchId: z.string().trim().min(1),
});

export const serviceParamsSchema = z.object({
  serviceId: z.string().trim().min(1),
});

export const listServiceQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: serviceStatusEnum.optional(),
});

export const createServiceSchema = z.object({
  name: z.string().trim().min(2).max(100),
  duration_mins: z.number().int().min(5).max(480),
  price: z.number().min(0),
});

export const updateServiceSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    duration_mins: z.number().int().min(5).max(480).optional(),
    price: z.number().min(0).optional(),
    status: serviceStatusEnum.optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.duration_mins !== undefined ||
      data.price !== undefined ||
      data.status !== undefined,
    { message: 'At least one field must be provided' },
  );
