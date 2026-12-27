import { z } from 'zod';

export const branchIdParamsSchema = z.object({
  branchId: z.string().trim().min(1),
});
