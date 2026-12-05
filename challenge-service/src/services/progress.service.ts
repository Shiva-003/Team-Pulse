import type { PoolClient } from 'pg';
import * as db from '../db/queries';
import { deps } from '../deps';
import { newEvent } from '../events/publisher';
import type { ActivityCompleted, BadgeAwarded } from '../events/types';
import { logger } from '../logger';
import { checkInStreak, evaluateBadges } from './leaderboard.service';

// Awards every badge the person has now earned in one challenge and returns the new ones as events.
async function awardEarned(
  client: PoolClient,
  challenge: { id: string; title: string },
  userId: string,
  rules: db.BadgeRuleRow[],
  state: { score: number; streak: number },
): Promise<BadgeAwarded[]> {
  const awarded: BadgeAwarded[] = [];
  for (const rule of evaluateBadges(rules, state)) {
    if (await db.awardBadge(client, challenge.id, userId, rule.id)) {
      awarded.push(
        newEvent<BadgeAwarded>('BadgeAwarded', {
          userId,
          challengeId: challenge.id,
          challengeTitle: challenge.title,
          badgeName: rule.name,
        }),
      );
    }
  }
  return awarded;
}

// publish after the commit, a failed publish must not undo the scoring
async function publishAll(events: BadgeAwarded[]): Promise<void> {
  for (const ev of events) {
    try {
      await deps.publisher.publish(ev);
    } catch (err) {
      logger.error({ err, eventId: ev.id }, 'Failed to publish BadgeAwarded');
    }
  }
}

// Scores the user in every matching active challenge and awards badges.
// One transaction keyed on the event id, so a redelivery does nothing.
export async function handleActivityCompleted(event: ActivityCompleted): Promise<{ duplicate: boolean; scored: number; badges: number }> {
  const { data } = event;

  const result = await db.withTransaction(async (client) => {
    if (!(await db.markEventProcessed(client, event.id))) return null;

    const scored = await db.applyActivity(client, {
      userId: data.userId,
      completedOn: data.completedOn,
      activityType: data.activityType,
    });
    const rules = await db.listBadgeRulesFor(
      client,
      scored.map((s) => s.challengeId),
    );

    const awarded: BadgeAwarded[] = [];
    for (const s of scored) {
      awarded.push(
        ...(await awardEarned(
          client,
          { id: s.challengeId, title: s.title },
          data.userId,
          rules.filter((r) => r.challenge_id === s.challengeId),
          { score: s.score, streak: data.currentStreak },
        )),
      );
    }
    return { scored: scored.length, awarded };
  });

  if (!result) return { duplicate: true, scored: 0, badges: 0 };

  await publishAll(result.awarded);
  return { duplicate: false, scored: result.scored, badges: result.awarded.length };
}

export interface CheckInResult {
  // false when the person had already checked in today (nothing changes then)
  recorded: boolean;
  score: number | null;
  streak: number | null;
  newBadges: string[];
}

// "I did it today": one point per person, challenge and day. Safe to repeat.
export async function checkInToday(
  challenge: { id: string; title: string },
  userId: string,
  today: string,
): Promise<CheckInResult> {
  const result = await db.withTransaction(async (client) => {
    if (!(await db.recordCheckIn(client, challenge.id, userId, today))) return null;

    const score = await db.addPoint(client, challenge.id, userId);
    const streak = checkInStreak(await db.listCheckInDays(client, challenge.id, userId, today), today);
    const rules = await db.listBadgeRulesFor(client, [challenge.id]);
    const awarded = await awardEarned(client, challenge, userId, rules, { score, streak });
    return { score, streak, awarded };
  });

  if (!result) return { recorded: false, score: null, streak: null, newBadges: [] };

  await publishAll(result.awarded);
  return {
    recorded: true,
    score: result.score,
    streak: result.streak,
    newBadges: result.awarded.map((e) => e.data.badgeName),
  };
}
