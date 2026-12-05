import { beforeEach, describe, expect, it, vi } from 'vitest';
import { challenge, goal, habit, streak } from '../../test-utils/fixtures';
import { toDay } from '$lib/utils/date';

vi.mock('$lib/services/habitService', () => ({
  habitService: {
    list: vi.fn(),
    streaks: vi.fn(),
    listGoals: vi.fn(),
    listActivity: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    complete: vi.fn(),
    createGoal: vi.fn(),
    updateGoal: vi.fn(),
    removeGoal: vi.fn(),
  },
}));
vi.mock('$lib/services/challengeService', () => ({
  challengeService: { list: vi.fn(), create: vi.fn(), join: vi.fn(), leave: vi.fn() },
}));
vi.mock('$lib/services/notificationService', () => ({
  notificationService: { list: vi.fn(), unreadCount: vi.fn(), markRead: vi.fn(), markAllRead: vi.fn() },
}));

import { challengeService } from '$lib/services/challengeService';
import { habitService } from '$lib/services/habitService';
import { notificationService } from '$lib/services/notificationService';
import { challenges } from './challenges.svelte';
import { habits } from './habits.svelte';
import { notifications } from './notifications.svelte';
import { resetUserData } from './reset';

const hs = vi.mocked(habitService);
const cs = vi.mocked(challengeService);
const ns = vi.mocked(notificationService);

beforeEach(() => {
  vi.resetAllMocks();
  resetUserData();
});

describe('habits store', () => {
  it('loads habits together with their streaks', async () => {
    hs.list.mockResolvedValue({ items: [habit()], page: 1, pageSize: 50, total: 1 });
    hs.streaks.mockResolvedValue([streak()]);
    await habits.loadHabits();
    expect(habits.habits).toHaveLength(1);
    expect(habits.streaks['h1']?.current).toBe(3);
  });

  it('reports a load failure instead of throwing', async () => {
    hs.list.mockRejectedValue(new Error('down'));
    hs.streaks.mockResolvedValue([]);
    await habits.loadHabits();
    expect(habits.error).toBeTruthy();
    expect(habits.loading).toBe(false);
  });

  it('computes goal progress from the completions inside each goal', async () => {
    hs.listGoals.mockResolvedValue({ items: [goal()], page: 1, pageSize: 50, total: 1 });
    hs.listActivity.mockResolvedValue({ items: [], page: 1, pageSize: 1, total: 7 });
    await habits.loadGoals();
    expect(hs.listActivity).toHaveBeenCalledWith({
      from: '2026-01-01',
      to: '2026-12-31',
      activityType: 'steps',
      pageSize: 1,
    });
    expect(habits.goalCounts['g1']).toBe(7);
  });

  it('marking done uses the local day, updates the streak and advances matching goals only once', async () => {
    hs.listGoals.mockResolvedValue({
      items: [goal(), goal({ id: 'g2', activityType: 'sleep' })],
      page: 1,
      pageSize: 50,
      total: 2,
    });
    hs.listActivity.mockResolvedValue({ items: [], page: 1, pageSize: 1, total: 0 });
    await habits.loadGoals();

    const done = {
      activity: {
        id: 'a',
        habitId: 'h1',
        activityType: 'steps' as const,
        completedOn: toDay(),
        createdAt: '',
      },
      streak: streak({ current: 4 }),
      duplicate: false,
    };
    hs.complete.mockResolvedValue(done);
    await habits.complete('h1');
    expect(hs.complete).toHaveBeenCalledWith('h1', toDay());
    expect(habits.streaks['h1']?.current).toBe(4);
    expect(habits.goalCounts['g1']).toBe(1);
    expect(habits.goalCounts['g2']).toBe(0); // different activity type

    hs.complete.mockResolvedValue({ ...done, duplicate: true });
    await habits.complete('h1');
    expect(habits.goalCounts['g1']).toBe(1); // a duplicate does not count twice
  });

  it('create, update and remove keep the list in sync', async () => {
    hs.create.mockResolvedValue(habit({ id: 'h2', title: 'New' }));
    await habits.createHabit({ title: 'New', activityType: 'steps', scope: 'private' });
    expect(habits.habits.map((h) => h.id)).toEqual(['h2']);
    hs.update.mockResolvedValue(habit({ id: 'h2', title: 'Renamed' }));
    await habits.updateHabit('h2', { title: 'Renamed' });
    expect(habits.habits[0]?.title).toBe('Renamed');
    hs.remove.mockResolvedValue({ id: 'h2', deleted: true });
    await habits.removeHabit('h2');
    expect(habits.habits).toEqual([]);
    expect(habits.total).toBe(0);
  });
});

describe('challenges store', () => {
  it('joining and leaving update the joined flag and participant count', async () => {
    cs.list.mockResolvedValue({
      items: [challenge({ participantCount: 2 })],
      page: 1,
      pageSize: 12,
      total: 1,
    });
    await challenges.load();
    const id = challenges.items[0]!.id;

    cs.join.mockResolvedValue({ challengeId: id, joined: true, alreadyJoined: false, teamId: null });
    await challenges.join(id);
    expect(challenges.items[0]).toMatchObject({ joined: true, participantCount: 3 });

    cs.leave.mockResolvedValue({ challengeId: id, joined: false });
    await challenges.leave(id);
    expect(challenges.items[0]).toMatchObject({ joined: false, participantCount: 2 });
  });

  it('does not double count when the user had already joined', async () => {
    cs.list.mockResolvedValue({
      items: [challenge({ participantCount: 2 })],
      page: 1,
      pageSize: 12,
      total: 1,
    });
    await challenges.load();
    const id = challenges.items[0]!.id;
    cs.join.mockResolvedValue({ challengeId: id, joined: true, alreadyJoined: true, teamId: null });
    await challenges.join(id);
    expect(challenges.items[0]?.participantCount).toBe(2);
  });
});

describe('notifications store', () => {
  it('marking one read lowers the unread badge once, never below zero', async () => {
    ns.list.mockResolvedValue({
      items: [
        { id: 'n1', type: 'badge_awarded', title: 't', body: 'b', data: {}, createdAt: '', read: false },
      ],
      page: 1,
      pageSize: 20,
      total: 1,
    });
    ns.markRead.mockResolvedValue({ id: 'n1', read: true });
    await notifications.load();
    notifications.unread = 1;
    await notifications.markRead('n1');
    await notifications.markRead('n1');
    expect(notifications.unread).toBe(0);
    expect(notifications.items[0]?.read).toBe(true);
  });

  it('polling failures keep the last known count', async () => {
    ns.unreadCount.mockResolvedValueOnce(4).mockRejectedValueOnce(new Error('offline'));
    await notifications.refreshCount();
    await notifications.refreshCount();
    expect(notifications.unread).toBe(4);
  });
});

describe('resetUserData', () => {
  it('clears everything loaded for the previous user', async () => {
    hs.list.mockResolvedValue({ items: [habit()], page: 1, pageSize: 50, total: 1 });
    hs.streaks.mockResolvedValue([streak()]);
    await habits.loadHabits();
    notifications.unread = 5;
    resetUserData();
    expect(habits.habits).toEqual([]);
    expect(habits.streaks).toEqual({});
    expect(notifications.unread).toBe(0);
  });
});
