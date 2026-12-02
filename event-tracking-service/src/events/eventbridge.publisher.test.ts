import { PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { describe, expect, it, vi } from 'vitest';
import { EventBridgePublisher } from './publisher';
import type { DomainEvent } from './types';

const event: DomainEvent = {
  id: 'evt-1',
  type: 'BadgeAwarded',
  occurredAt: '2026-05-10T08:00:00.000Z',
  data: { userId: 'u', challengeId: 'c', challengeTitle: 'T', badgeName: 'B' },
};

describe('EventBridgePublisher', () => {
  it('puts the whole event envelope on the bus, typed by DetailType', async () => {
    const send = vi.fn().mockResolvedValue({ FailedEntryCount: 0, Entries: [{ EventId: 'x' }] });
    await new EventBridgePublisher({ send }, 'my-bus').publish(event);
    const cmd = send.mock.calls[0]![0] as PutEventsCommand;
    expect(cmd).toBeInstanceOf(PutEventsCommand);
    expect(cmd.input.Entries).toHaveLength(1);
    expect(cmd.input.Entries![0]).toMatchObject({ EventBusName: 'my-bus', Source: 'teampulse', DetailType: 'BadgeAwarded' });
    expect(JSON.parse(cmd.input.Entries![0]!.Detail!)).toEqual(event);
  });

  it('never throws when AWS fails or rejects the entry (the user request must not fail)', async () => {
    await expect(new EventBridgePublisher({ send: vi.fn().mockRejectedValue(new Error('boom')) }).publish(event)).resolves.toBeUndefined();
    const rejected = vi.fn().mockResolvedValue({ FailedEntryCount: 1, Entries: [{ ErrorCode: 'X' }] });
    await expect(new EventBridgePublisher({ send: rejected }).publish(event)).resolves.toBeUndefined();
  });
});
