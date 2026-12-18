import { z } from 'zod';

export const registerSchema = z.object({
  businessName: z.string().trim().min(2).max(100),
  branchName: z.string().trim().min(2).max(100),
  branchAddress: z.string().trim().max(250).optional(),
  ownerName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(8).max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
