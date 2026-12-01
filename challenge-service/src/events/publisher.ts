import { randomUUID } from 'node:crypto';
import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { config } from '../config';
import { logger } from '../logger';
import type { DomainEvent, DomainEventType } from './types';

export interface EventPublisher {
  publish(event: DomainEvent): Promise<void>;
}

// new event with a fresh id and timestamp
export function newEvent<E extends DomainEvent>(type: E['type'], data: E['data']): E {
  return { id: randomUUID(), type, occurredAt: new Date().toISOString(), data } as E;
}

// who consumes which events (local only, EventBridge rules do this in AWS)
export function subscriberUrls(type: DomainEventType): string[] {
  const urls: Partial<Record<DomainEventType, (string | undefined)[]>> = {
    ActivityCompleted: [config.CHALLENGE_SERVICE_URL, config.INSIGHT_SERVICE_URL],
    StreakMilestone: [config.NOTIFICATION_SERVICE_URL],
    BadgeAwarded: [config.NOTIFICATION_SERVICE_URL],
    ChallengeCreated: [config.NOTIFICATION_SERVICE_URL],
    ChallengeEndingSoon: [config.NOTIFICATION_SERVICE_URL],
  };
  return (urls[type] ?? []).filter((u): u is string => Boolean(u));
}

type Fetch = typeof fetch;

// Local transport: POST to each subscriber with retries.
// Delivery is at-least-once, so consumers dedupe on event.id.
// A failed delivery is only logged.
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

// AWS transport: put the event on the bus (Detail is the whole event).
// Failures are only logged, like the local transport.
export class EventBridgePublisher implements EventPublisher {
  constructor(
    private readonly client: Pick<EventBridgeClient, 'send'> = new EventBridgeClient({ region: config.AWS_REGION, maxAttempts: 3 }),
    private readonly busName: string = config.EVENT_BUS_NAME,
  ) {}

  async publish(event: DomainEvent): Promise<void> {
    try {
      const res = await this.client.send(
        new PutEventsCommand({
          Entries: [
            {
              EventBusName: this.busName,
              Source: 'teampulse',
              DetailType: event.type,
              Detail: JSON.stringify(event),
              Time: new Date(event.occurredAt),
            },
          ],
        }),
      );
      if (res.FailedEntryCount) {
        logger.error({ eventId: event.id, type: event.type, failure: res.Entries?.[0] }, 'EventBridge rejected the event');
      }
    } catch (err) {
      logger.error({ err, eventId: event.id, type: event.type }, 'EventBridge publish failed');
    }
  }
}

// keeps events in memory (tests)
export class InMemoryPublisher implements EventPublisher {
  public events: DomainEvent[] = [];
  async publish(event: DomainEvent): Promise<void> {
    this.events.push(event);
  }
}

// eventbridge in AWS, http locally
export function createPublisher(): EventPublisher {
  return config.EVENT_TRANSPORT === 'eventbridge' ? new EventBridgePublisher() : new LocalHttpPublisher();
}
