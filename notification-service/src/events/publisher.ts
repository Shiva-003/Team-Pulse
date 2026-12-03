import { randomUUID } from 'node:crypto';
import { config } from '../config';
import { logger } from '../logger';
import type { DomainEvent, DomainEventType } from './types';

export interface EventPublisher {
  publish(event: DomainEvent): Promise<void>;
}

export function newEvent<E extends DomainEvent>(type: E['type'], data: E['data']): E {
  return { id: randomUUID(), type, occurredAt: new Date().toISOString(), data } as E;
}

// Which services get which events (local only, EventBridge handles this in AWS).
export function subscriberUrls(type: DomainEventType): string[] {
  const urls: Partial<Record<DomainEventType, (string | undefined)[]>> = {
    ActivityCompleted: [config.CHALLENGE_SERVICE_URL, config.INSIGHT_SERVICE_URL],
    StreakMilestone: [config.NOTIFICATION_SERVICE_URL],
    BadgeAwarded: [config.NOTIFICATION_SERVICE_URL],
    ChallengeCreated: [config.NOTIFICATION_SERVICE_URL],
  };
  return (urls[type] ?? []).filter((u): u is string => Boolean(u));
}

type Fetch = typeof fetch;

// Posts the event to each subscriber with retries. Delivery is at-least-once,
// so consumers must handle repeats by event id. A failure is logged, never thrown.
export class LocalHttpPublisher implements EventPublisher {
  constructor(
    private readonly fetchImpl: Fetch = fetch,
    private readonly retries = 3,
    private readonly backoffMs = 200,
  ) {}

  async publish(event: DomainEvent): Promise<void> {
    await Promise.all(subscriberUrls(event.type).map((base) => this.deliver(base, event)));
  }

  private async deliver(base: string, event: DomainEvent): Promise<void> {
    const url = `${base.replace(/\/$/, '')}/internal/events`;
    for (let attempt = 1; attempt <= this.retries; attempt++) {
      try {
        const res = await this.fetchImpl(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-internal-key': config.INTERNAL_API_KEY },
          body: JSON.stringify(event),
          signal: AbortSignal.timeout(3000),
        });
        if (res.ok) return;
        if (res.status >= 400 && res.status < 500) {
          logger.error({ url, status: res.status, eventId: event.id }, 'Event rejected by subscriber');
          return;
        }
        throw new Error(`HTTP ${res.status}`);
      } catch (err) {
        if (attempt === this.retries) {
          logger.error({ err, url, eventId: event.id, type: event.type }, 'Event delivery failed');
          return;
        }
        await new Promise((r) => setTimeout(r, this.backoffMs * attempt));
      }
    }
  }
}

// Keeps events in memory, for tests.
export class InMemoryPublisher implements EventPublisher {
  public events: DomainEvent[] = [];
  async publish(event: DomainEvent): Promise<void> {
    this.events.push(event);
  }
}

// Swap point for an EventBridge publisher later.
export function createPublisher(): EventPublisher {
  return new LocalHttpPublisher();
}
