import { z } from 'zod';
import { ROLES } from '$lib/types/user';

const email = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Enter an email')
  .email('Enter a valid email address')
  .max(254);
const fullName = z.string().trim().min(1, 'Enter a name').max(100, 'Keep the name under 100 characters');
const password = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(128, 'Keep the password under 128 characters');

export const createUserSchema = z.object({
  email,
  fullName,
  role: z.enum(ROLES, { message: 'Choose a role' }),
  password,
  teamIds: z.array(z.string().uuid()).max(20).default([]),
});

/** Editing: the password is optional and only sent when the admin types a new one. */
export const editUserSchema = z.object({
  fullName,
  role: z.enum(ROLES, { message: 'Choose a role' }),
  isActive: z.boolean(),
  password: password.optional(),
});

export const teamSchema = z.object({
  name: z.string().trim().min(1, 'Enter a team name').max(100, 'Keep the name under 100 characters'),
  managerId: z.string().uuid().nullable().default(null),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type EditUserInput = z.infer<typeof editUserSchema>;
export type TeamInput = z.infer<typeof teamSchema>;
