import * as db from '../db/queries';
import { deps } from '../deps';
import { newEvent } from '../events/publisher';
import type { ActivityCompleted, BadgeAwarded } from '../events/types';
import { logger } from '../logger';
import { evaluateBadges } from './leaderboard.service';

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
      const earned = evaluateBadges(
        rules.filter((r) => r.challenge_id === s.challengeId),
        { score: s.score, streak: data.currentStreak },
      );
      for (const rule of earned) {
        if (await db.awardBadge(client, s.challengeId, data.userId, rule.id)) {
          awarded.push(
            newEvent<BadgeAwarded>('BadgeAwarded', {
              userId: data.userId,
              challengeId: s.challengeId,
              challengeTitle: s.title,
              badgeName: rule.name,
            }),
          );
        }
      }
    }
    return { scored: scored.length, awarded };
  });

  if (!result) return { duplicate: true, scored: 0, badges: 0 };

  // publish after the commit, a failed publish must not undo the scoring
  for (const ev of result.awarded) {
    try {
      await deps.publisher.publish(ev);
    } catch (err) {
      logger.error({ err, eventId: ev.id }, 'Failed to publish BadgeAwarded');
    }
  }
  return { duplicate: false, scored: result.scored, badges: result.awarded.length };
}
