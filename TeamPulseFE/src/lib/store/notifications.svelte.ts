import { NOTIFICATION_POLL_MS } from '$lib/config';
import { toApiError } from '$lib/services/apiClient';
import { notificationService } from '$lib/services/notificationService';
import type { AppNotification } from '$lib/types/notification';

// Polls the unread count while the tab is visible, and again when it becomes visible.
class NotificationsStore {
  unread = $state(0);
  items = $state<AppNotification[]>([]);
  total = $state(0);
  loading = $state(false);
  error = $state<string | null>(null);

  #timer: ReturnType<typeof setInterval> | null = null;
  #onVisible = () => {
    if (document.visibilityState === 'visible') void this.refreshCount();
  };

  startPolling(): void {
    this.stopPolling();
    void this.refreshCount();
    this.#timer = setInterval(() => {
      if (document.visibilityState === 'visible') void this.refreshCount();
    }, NOTIFICATION_POLL_MS);
    document.addEventListener('visibilitychange', this.#onVisible);
  }

  stopPolling(): void {
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = null;
    document.removeEventListener('visibilitychange', this.#onVisible);
  }

  /** Errors are ignored so a flaky connection does not spam the user. */
  async refreshCount(): Promise<void> {
    try {
      this.unread = await notificationService.unreadCount();
    } catch {
      // keep the last count
    }
  }

  async load(opts: { unread?: boolean; page?: number; pageSize?: number } = {}): Promise<void> {
    this.loading = true;
    this.error = null;
    try {
      const page = await notificationService.list(opts);
      this.items = page.items;
      this.total = page.total;
    } catch (err) {
      this.error = toApiError(err).message;
    } finally {
      this.loading = false;
    }
  }

  async markRead(id: string): Promise<void> {
    await notificationService.markRead(id);
    const item = this.items.find((n) => n.id === id);
    if (item && !item.read) {
      item.read = true;
      this.unread = Math.max(0, this.unread - 1);
    }
  }

  async markAllRead(): Promise<void> {
    await notificationService.markAllRead();
    this.items.forEach((n) => (n.read = true));
    this.unread = 0;
  }

  reset(): void {
    this.stopPolling();
    this.unread = 0;
    this.items = [];
    this.total = 0;
    this.error = null;
  }
}

export const notifications = new NotificationsStore();
