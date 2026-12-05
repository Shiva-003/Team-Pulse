import { render, screen, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Challenge, IndividualEntry, TeamEntry } from '$lib/types/challenge';
import type { Habit, Streak } from '$lib/types/habit';
import type { AppNotification } from '$lib/types/notification';
import type { User } from '$lib/types/user';
import ChallengeCard from './ChallengeCard.svelte';
import FilterBar from './FilterBar.svelte';
import HabitCard from './HabitCard.svelte';
import LeaderboardTable from './LeaderboardTable.svelte';
import Navbar from './Navbar.svelte';
import NotificationCard from './NotificationCard.svelte';
import ProgressRing from './ProgressRing.svelte';
import Sidebar from './Sidebar.svelte';
import StatCard from './StatCard.svelte';
import TrendChart from './TrendChart.svelte';

const user = (role: User['role']): User => ({
  id: 'u1',
  email: 'u@x.y',
  fullName: 'Alpha One',
  role,
  isActive: true,
  teamIds: [],
  managedTeamIds: [],
  teamNames: {},
});

describe('Sidebar', () => {
  it('shows Admin only to admins and marks the current page', () => {
    const { unmount } = render(Sidebar, { user: user('employee'), currentPath: '/habits' });
    expect(screen.queryByRole('link', { name: 'Admin' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Habits' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Dashboard' })).not.toHaveAttribute('aria-current');
    unmount();

    render(Sidebar, { user: user('admin'), currentPath: '/dashboard' });
    expect(screen.getByRole('link', { name: 'Admin' })).toBeInTheDocument();
  });

  it('keeps Challenges highlighted on a single challenge page', () => {
    render(Sidebar, { user: user('employee'), currentPath: '/challenge/abc' });
    expect(screen.getByRole('link', { name: 'Challenges' })).toHaveAttribute('aria-current', 'page');
  });
});

describe('Navbar', () => {
  it('announces unread notifications and signs out', async () => {
    const onlogout = vi.fn();
    render(Navbar, { user: user('manager'), unread: 3, onlogout });
    expect(screen.getByRole('link', { name: 'Notifications, 3 unread' })).toBeInTheDocument();
    expect(screen.getByText('Manager')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(onlogout).toHaveBeenCalledOnce();
  });

  it('has a plain bell label when everything is read', () => {
    render(Navbar, { user: user('employee'), unread: 0 });
    expect(screen.getByRole('link', { name: 'Notifications' })).toBeInTheDocument();
  });
});

describe('ProgressRing and StatCard', () => {
  it('exposes progress as text and clamps out-of-range values', () => {
    const { unmount } = render(ProgressRing, { value: 0.4286, label: 'Weekly goal' });
    expect(screen.getByRole('img', { name: 'Weekly goal: 43%' })).toBeInTheDocument();
    unmount();
    render(ProgressRing, { value: 7, label: 'Over' });
    expect(screen.getByRole('img', { name: 'Over: 100%' })).toBeInTheDocument();
  });

  it('formats numbers', () => {
    render(StatCard, { label: 'Completions', value: 12345, hint: 'last 30 days' });
    expect(screen.getByText('12,345')).toBeInTheDocument();
    expect(screen.getByText('last 30 days')).toBeInTheDocument();
  });
});

describe('LeaderboardTable', () => {
  const individual: IndividualEntry[] = [
    { rank: 1, userId: 'a', name: 'Ann', teamName: 'Alpha', score: 10 },
    { rank: 1, userId: 'me', name: 'Me', teamName: 'Alpha', score: 10 },
    { rank: 3, userId: 'c', name: 'Cy', teamName: null, score: 4 },
  ];

  it('shows ties with shared ranks and highlights the signed-in participant', () => {
    render(LeaderboardTable, { view: 'individual', entries: individual, currentUserId: 'me' });
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getAllByRole('cell')[0]!.textContent)).toEqual(['1', '1', '3']);
    expect(screen.getByText('You')).toBeInTheDocument();
  });

  it('renders the team board without any person-level columns', () => {
    const teams: TeamEntry[] = [
      { rank: 1, teamId: 't', teamName: 'Team Alpha', score: 30, participants: 6, average: 5 },
    ];
    render(LeaderboardTable, { view: 'team', entries: teams });
    expect(screen.getByRole('columnheader', { name: 'Participants' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Name' })).toBeNull();
    expect(screen.getByText('Team Alpha')).toBeInTheDocument();
  });

  it('explains an empty board', () => {
    render(LeaderboardTable, { view: 'team', entries: [] });
    expect(screen.getByText(/No scores yet/)).toBeInTheDocument();
  });
});

describe('TrendChart', () => {
  it('summarises the chart in text and offers a table of the same numbers', () => {
    render(TrendChart, {
      title: 'Completions per week',
      series: [
        { period: '2026-03-02', completions: 3 },
        { period: '2026-03-09', completions: 0 },
        { period: '2026-03-16', completions: 5 },
      ],
    });
    expect(screen.getByRole('img', { name: /8 completions across 3 periods/ })).toBeInTheDocument();
    const table = screen.getByRole('table', { hidden: true });
    expect(within(table).getAllByRole('row', { hidden: true })).toHaveLength(4);
  });

  it('says so when there is no data', () => {
    render(TrendChart, { title: 'Empty', series: [] });
    expect(screen.getByText('No activity in this period.')).toBeInTheDocument();
  });
});

describe('HabitCard', () => {
  const habit: Habit = {
    id: 'h1',
    ownerId: 'u1',
    title: 'Morning walk',
    description: '',
    activityType: 'steps',
    scope: 'private',
    teamId: null,
    isActive: true,
    createdAt: '',
    updatedAt: '',
  };
  const streak: Streak = {
    habitId: 'h1',
    current: 4,
    longest: 9,
    lastCompletedOn: '2026-03-01',
    active: true,
  };

  it('shows the streak and lets the owner mark it done', async () => {
    const oncomplete = vi.fn();
    render(HabitCard, { habit, streak, oncomplete });
    expect(screen.getByText('Private')).toBeInTheDocument();
    expect(screen.getByText('4 days')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mark done today' }));
    expect(oncomplete).toHaveBeenCalledWith(habit);
  });

  it('hides the action for watch-only and paused habits, and disables it while saving', () => {
    const { unmount } = render(HabitCard, { habit, canComplete: false });
    expect(screen.queryByRole('button')).toBeNull();
    unmount();
    const { unmount: u2 } = render(HabitCard, { habit: { ...habit, isActive: false } });
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Paused')).toBeInTheDocument();
    u2();
    render(HabitCard, { habit, busy: true });
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  });
});

describe('ChallengeCard', () => {
  const challenge: Challenge = {
    id: 'c1',
    title: 'March steps',
    description: 'Walk more',
    activityType: 'steps',
    startDate: '2026-03-01',
    endDate: '2026-03-31',
    teamId: null,
    status: 'active',
    participantCount: 1,
    joined: false,
    canManage: false,
  };

  it('offers Join only to people who can join', async () => {
    const onjoin = vi.fn();
    const { unmount } = render(ChallengeCard, { challenge, canJoin: false });
    expect(screen.queryByRole('button', { name: 'Join' })).toBeNull();
    unmount();
    render(ChallengeCard, { challenge, canJoin: true, onjoin });
    await userEvent.click(screen.getByRole('button', { name: 'Join' }));
    expect(onjoin).toHaveBeenCalledWith(challenge);
    expect(screen.getByText(/1 participant/)).toBeInTheDocument();
  });

  it('shows Joined with Leave while running, and no actions once completed', () => {
    const { unmount } = render(ChallengeCard, { challenge: { ...challenge, joined: true }, canJoin: true });
    expect(screen.getByText('Joined')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Leave' })).toBeInTheDocument();
    unmount();
    render(ChallengeCard, { challenge: { ...challenge, joined: true, status: 'completed' }, canJoin: true });
    expect(screen.queryByRole('button', { name: 'Leave' })).toBeNull();
    expect(screen.getByText('Completed')).toBeInTheDocument();
  });
});

describe('NotificationCard', () => {
  const n: AppNotification = {
    id: 'n1',
    type: 'badge_awarded',
    title: 'Badge earned: Gold',
    body: 'You earned it.',
    data: {},
    createdAt: new Date().toISOString(),
    read: false,
  };

  it('marks unread items and reports the click', async () => {
    const onread = vi.fn();
    render(NotificationCard, { notification: n, onread });
    expect(screen.getByText('New')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mark read' }));
    expect(onread).toHaveBeenCalledWith(n);
  });

  it('has no action once read', () => {
    render(NotificationCard, { notification: { ...n, read: true } });
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText('New')).toBeNull();
  });
});

describe('FilterBar', () => {
  it('reports changes and clears everything', async () => {
    const onchange = vi.fn();
    render(FilterBar, { showStatus: true, showDates: true, showSearch: true, onchange });
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();

    await userEvent.selectOptions(screen.getByLabelText('Activity type'), 'sleep');
    expect(onchange).toHaveBeenCalled();
    expect(screen.getByLabelText('Activity type')).toHaveValue('sleep');

    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByLabelText('Activity type')).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();
  });
});
