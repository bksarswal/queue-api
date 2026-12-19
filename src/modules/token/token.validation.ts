import { z } from 'zod';

export const publicBranchParamsSchema = z.object({
  branchId: z.string().trim().min(1),
});
