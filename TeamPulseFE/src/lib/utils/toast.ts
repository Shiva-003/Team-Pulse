import { ui } from '$lib/store/ui.svelte';
import { ApiError } from '$lib/services/apiClient';

export const toast = {
  success: (message: string) => ui.addToast('success', message),
  info: (message: string) => ui.addToast('info', message),
  warning: (message: string) => ui.addToast('warning', message),
  error: (message: string) => ui.addToast('error', message),
  /** Uses the API's message when there is one. */
  fromError(err: unknown, fallback = 'Something went wrong. Please try again.') {
    ui.addToast('error', err instanceof ApiError ? err.message : fallback);
  },
};
