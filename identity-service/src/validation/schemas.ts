import { z } from 'zod';
import { ROLES } from '../types/auth';

const email = z.string().trim().toLowerCase().email().max(254);
export const password = z.string().min(10, 'Password must be at least 10 characters').max(128);
const fullName = z.string().trim().min(1).max(100);

export const loginSchema = z.object({ email, password: z.string().min(1).max(128) });

export const profileUpdateSchema = z
  .object({
    fullName: fullName.optional(),
    currentPassword: z.string().min(1).max(128).optional(),
    newPassword: password.optional(),
  })
  .refine((v) => v.fullName !== undefined || v.newPassword !== undefined, { message: 'Nothing to update' })
  .refine((v) => (v.newPassword === undefined) === (v.currentPassword === undefined), {
    message: 'currentPassword and newPassword must be provided together',
    path: ['currentPassword'],
  });

export const createUserSchema = z.object({
  email,
  fullName,
  role: z.enum(ROLES),
  password,
  teamIds: z.array(z.string().uuid()).max(20).optional(),
});

export const updateUserSchema = z
  .object({
    fullName: fullName.optional(),
    role: z.enum(ROLES).optional(),
    isActive: z.boolean().optional(),
    password: password.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

export const listUsersQuery = z.object({
  role: z.enum(ROLES).optional(),
  q: z.string().trim().min(1).max(100).optional(),
});

export const createTeamSchema = z.object({
  name: z.string().trim().min(1).max(100),
  managerId: z.string().uuid().nullable().optional(),
});

export const updateTeamSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    managerId: z.string().uuid().nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

export const idParam = z.object({ id: z.string().uuid() });
export const memberParams = z.object({ id: z.string().uuid(), userId: z.string().uuid() });
export const addMemberSchema = z.object({ userId: z.string().uuid() });
