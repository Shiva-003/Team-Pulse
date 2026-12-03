import * as db from '../db/queries';
import type { DomainEvent } from '../events/types';
import { logger } from '../logger';

function endsWhen(daysLeft: number): string {
  if (daysLeft === 0) return 'today';
  if (daysLeft === 1) return 'tomorrow';
  return `in ${daysLeft} days`;
}

function audienceOf(row: db.NotificationRow): string {
  if (row.user_id) return `user:${row.user_id}`;
  if (row.team_id) return `team:${row.team_id}`;
  return 'everyone';
}

// Returns null for events we do not notify about.
export function toNotification(event: DomainEvent): db.NewNotification | null {
  switch (event.type) {
    case 'StreakMilestone':
      return {
        userId: event.data.userId,
        teamId: null,
        type: 'streak_milestone',
        title: `${event.data.streak}-day streak!`,
        body: `You have kept up "${event.data.habitTitle}" for ${event.data.streak} days in a row. Keep going!`,
        data: { habitId: event.data.habitId, streak: event.data.streak },
        sourceEventId: event.id,
      };
    case 'BadgeAwarded':
      return {
        userId: event.data.userId,
        teamId: null,
        type: 'badge_awarded',
        title: `Badge earned: ${event.data.badgeName}`,
        body: `You earned the "${event.data.badgeName}" badge in "${event.data.challengeTitle}".`,
        data: { challengeId: event.data.challengeId, badge: event.data.badgeName },
        sourceEventId: event.id,
      };
    case 'ChallengeCreated':
      return {
        userId: null,
        teamId: event.data.teamId, // null = announced to everyone
        type: 'challenge_announced',
        title: `New challenge: ${event.data.title}`,
        body: `Runs from ${event.data.startDate} to ${event.data.endDate}. Join it from the Challenges page.`,
        data: { challengeId: event.data.challengeId },
        sourceEventId: event.id,
      };
    case 'ChallengeEndingSoon':
      return {
        userId: event.data.userId,
        teamId: null,
        type: 'challenge_reminder',
        title: `"${event.data.challengeTitle}" ends ${endsWhen(event.data.daysLeft)}`,
        body: `Log your activities before ${event.data.endDate} to climb the leaderboard.`,
        data: { challengeId: event.data.challengeId, endDate: event.data.endDate },
        sourceEventId: event.id,
      };
    default:
      return null;
  }
}

// Saves the notification and logs it. Safe to call twice with the same event id.
export async function handleEvent(event: DomainEvent): Promise<{ created: boolean; ignored: boolean }> {
  const n = toNotification(event);
  if (!n) return { created: false, ignored: true };

  const row = await db.insertNotification(n);
  if (!row) return { created: false, ignored: false }; // duplicate delivery

  logger.info(
    {
      notificationId: row.id,
      type: row.type,
      audience: audienceOf(row),
      title: row.title,
      eventId: event.id,
    },
    'notification created',
  );
  return { created: true, ignored: false };
}

export const notificationView = (n: db.NotificationRow) => ({
  id: n.id,
  type: n.type,
  title: n.title,
  body: n.body,
  data: n.data,
  createdAt: n.created_at,
  read: n.read ?? false,
});
