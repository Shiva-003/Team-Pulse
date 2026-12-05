import { TOAST_MS } from '$lib/config';

export type ToastKind = 'success' | 'info' | 'warning' | 'error';
export interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

const MAX_TOASTS = 4;

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  /** Styles the confirm button as destructive. */
  danger: boolean;
}

class UiStore {
  toasts = $state<Toast[]>([]);
  sidebarOpen = $state(false);
  pendingConfirm = $state<ConfirmRequest | null>(null);
  #resolveConfirm: ((ok: boolean) => void) | null = null;
  #nextId = 1;

  /** Resolves `true` only if the user chooses to continue. */
  confirm(opts: {
    title: string;
    message: string;
    confirmLabel?: string;
    danger?: boolean;
  }): Promise<boolean> {
    this.#resolveConfirm?.(false); // a new question replaces an unanswered one
    this.pendingConfirm = { confirmLabel: 'Confirm', danger: true, ...opts };
    return new Promise((resolve) => {
      this.#resolveConfirm = resolve;
    });
  }

  answerConfirm(ok: boolean): void {
    this.pendingConfirm = null;
    this.#resolveConfirm?.(ok);
    this.#resolveConfirm = null;
  }

  addToast(kind: ToastKind, message: string, ms: number = TOAST_MS): number {
    const id = this.#nextId++;
    this.toasts = [...this.toasts, { id, kind, message }].slice(-MAX_TOASTS);
    if (ms > 0) setTimeout(() => this.dismissToast(id), ms);
    return id;
  }

  dismissToast(id: number): void {
    this.toasts = this.toasts.filter((t) => t.id !== id);
  }

  toggleSidebar(open: boolean = !this.sidebarOpen): void {
    this.sidebarOpen = open;
  }
}

export const ui = new UiStore();
