import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '$lib/types/user';

const goto = vi.fn();
vi.mock('$app/navigation', () => ({ goto: (...a: unknown[]) => goto(...a) }));
vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/login?next=%2Fhabits') } }));
vi.mock('$lib/services/authService', () => ({
  authService: { restore: vi.fn(), login: vi.fn(), logout: vi.fn() },
}));

import { ApiError } from '$lib/services/apiClient';
import { authService } from '$lib/services/authService';
import Login from './+page.svelte';

const svc = vi.mocked(authService);
const user: User = {
  id: 'u1',
  email: 'a@b.co',
  fullName: 'A',
  role: 'employee',
  isActive: true,
  teamIds: [],
  managedTeamIds: [],
  teamNames: {},
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('login page', () => {
  it('validates before calling the API', async () => {
    render(Login);
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Enter your email')).toBeInTheDocument();
    expect(screen.getByText('Enter your password')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(svc.login).not.toHaveBeenCalled();
  });

  it('signs in and goes to the page the user was heading for', async () => {
    svc.login.mockResolvedValue({ accessToken: 't', expiresIn: 900, user });
    render(Login);
    await userEvent.type(screen.getByLabelText('Email'), 'A@B.co');
    await userEvent.type(screen.getByLabelText('Password'), 'secret-pass');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(goto).toHaveBeenCalledWith('/habits', { replaceState: true }));
    expect(svc.login).toHaveBeenCalledWith({ email: 'a@b.co', password: 'secret-pass' });
  });

  it('shows the server message on failure and clears the password', async () => {
    svc.login.mockRejectedValue(new ApiError('Invalid email or password', 401, 'UNAUTHORIZED'));
    render(Login);
    await userEvent.type(screen.getByLabelText('Email'), 'a@b.co');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(screen.getByLabelText('Password')).toHaveValue('');
    expect(goto).not.toHaveBeenCalled();
  });
});
