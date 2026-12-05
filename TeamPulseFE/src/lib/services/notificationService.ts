import type { Page } from '$lib/types/common';
import type { AppNotification } from '$lib/types/notification';
import { api } from './apiClient';

export const notificationService = {
  list: (opts: { unread?: boolean; page?: number; pageSize?: number } = {}) =>
    api.get<Page<AppNotification>>('/notifications', opts),
  /** Cheap call used by the navbar badge's polling loop. */
  unreadCount: () => api.get<{ unread: number }>('/notifications/unread-count').then((r) => r.unread),
  markRead: (id: string) => api.post<{ id: string; read: true }>(`/notifications/${id}/read`),
  markAllRead: () => api.post<{ updated: number }>('/notifications/read-all'),
};
