import { z } from 'zod';

const password = z.string().min(10, 'Password must be at least 10 characters').max(128);

/** Name change and/or password change; a password change needs the current password too. */
export const profileSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(1, 'Enter your name')
      .max(100, 'Keep the name under 100 characters')
      .optional(),
    currentPassword: z.string().min(1, 'Enter your current password').max(128).optional(),
    newPassword: password.optional(),
  })
  .refine((v) => v.fullName !== undefined || v.newPassword !== undefined, { message: 'Nothing to update' })
  .refine((v) => (v.newPassword === undefined) === (v.currentPassword === undefined), {
    message: 'Enter both your current and new password',
    path: ['currentPassword'],
  });

export type ProfileInput = z.infer<typeof profileSchema>;
