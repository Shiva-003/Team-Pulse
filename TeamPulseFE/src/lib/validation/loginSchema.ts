import { z } from 'zod';

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'Enter your email')
    .email('Enter a valid email address')
    .max(254),
  password: z.string().min(1, 'Enter your password').max(128),
});

export type LoginInput = z.infer<typeof loginSchema>;
