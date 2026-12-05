export type NotificationType =
  'streak_milestone' | 'badge_awarded' | 'challenge_announced' | 'challenge_reminder';

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  data: Record<string, unknown>;
  createdAt: string;
  read: boolean;
}
