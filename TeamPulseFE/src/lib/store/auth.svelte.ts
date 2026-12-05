import { toApiError } from '$lib/services/apiClient';
import { authService } from '$lib/services/authService';
import { clearSession, onSessionEvent } from '$lib/services/session';
import type { AuthStatus, LoginCredentials } from '$lib/types/auth';
import type { Role, User } from '$lib/types/user';
import { hasRole } from '$lib/utils/role';

// Who is signed in. The tokens live in services/session.ts and an httpOnly cookie, not here.
class AuthStore {
  user = $state<User | null>(null);
  /** `unknown` until the first session restore attempt finishes. */
  status = $state<AuthStatus>('unknown');
  /** Set when restoring failed for a reason other than being signed out (like the server being down). */
  error = $state<string | null>(null);

  #init: Promise<void> | null = null;
  #listening = false;

  get isAuthenticated(): boolean {
    return this.status === 'authenticated' && this.user !== null;
  }

  get role(): Role | null {
    return this.user?.role ?? null;
  }

  hasRole(...roles: Role[]): boolean {
    return hasRole(this.user, ...roles);
  }

  /** Restores the session once per page load. Safe to call from many places. */
  init(): Promise<void> {
    this.#listen();
    this.#init ??= this.#restore();
    return this.#init;
  }

  async #restore(): Promise<void> {
    try {
      const session = await authService.restore();
      this.#apply(session?.user ?? null);
    } catch (err) {
      this.#apply(null);
      this.error = toApiError(err).message;
      this.#init = null; // so the next init() can retry
    }
  }

  async login(credentials: LoginCredentials): Promise<User> {
    this.#listen();
    const session = await authService.login(credentials);
    this.#apply(session.user);
    return session.user;
  }

  /** Always signs out locally, even if the server cannot be reached. */
  async logout(): Promise<void> {
    try {
      await authService.logout();
    } catch {
      /* best effort */
    } finally {
      this.#apply(null);
    }
  }

  /** Used after a profile edit so the new name shows without another request. */
  setUser(user: User): void {
    this.user = user;
  }

  #apply(user: User | null): void {
    this.user = user;
    this.status = user ? 'authenticated' : 'anonymous';
    this.error = null;
    if (!user) clearSession();
  }

  // Picks up silent token refreshes and expired sessions.
  #listen(): void {
    if (this.#listening) return;
    this.#listening = true;
    onSessionEvent((e) => {
      if (e.type === 'refreshed') this.#apply(e.user);
      else this.#apply(null);
    });
  }
}

export const auth = new AuthStore();
