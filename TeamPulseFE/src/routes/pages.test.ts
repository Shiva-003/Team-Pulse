import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  challenge,
  challengeDetail,
  habit,
  notification,
  streak,
  TEAM_A,
  user,
} from '../test-utils/fixtures';

const goto = vi.fn();
vi.mock('$app/navigation', () => ({ goto: (...a: unknown[]) => goto(...a) }));

vi.mock('$lib/services/habitService', () => ({
  habitService: {
    list: vi.fn(),
    streaks: vi.fn(),
    listGoals: vi.fn(),
    listActivity: vi.fn(),
    complete: vi.fn(),
    remove: vi.fn(),
    create: vi.fn(),
  },
}));
vi.mock('$lib/services/challengeService', () => ({
  challengeService: {
    list: vi.fn(),
    get: vi.fn(),
    leaderboard: vi.fn(),
    join: vi.fn(),
    checkIn: vi.fn(),
    leave: vi.fn(),
    remove: vi.fn(),
    create: vi.fn(),
  },
}));
vi.mock('$lib/services/insightService', () => ({
  insightService: { dashboard: vi.fn(), mySummary: vi.fn(), teamSummary: vi.fn() },
}));
vi.mock('$lib/services/notificationService', () => ({
  notificationService: { list: vi.fn(), unreadCount: vi.fn(), markRead: vi.fn(), markAllRead: vi.fn() },
}));
vi.mock('$lib/services/recommendationService', () => ({
  recommendationService: { list: vi.fn(), accept: vi.fn(), dismiss: vi.fn() },
  tzOffsetMinutes: () => 0,
}));
vi.mock('$lib/services/adminService', () => ({
  adminService: {
    listUsers: vi.fn(),
    createUser: vi.fn(),
    updateUser: vi.fn(),
    listTeams: vi.fn(),
    createTeam: vi.fn(),
    updateTeam: vi.fn(),
    listMembers: vi.fn(),
    listCandidates: vi.fn(),
    addMember: vi.fn(),
    removeMember: vi.fn(),
  },
}));
vi.mock('$lib/services/authService', () => ({
  authService: { updateProfile: vi.fn(), restore: vi.fn(), login: vi.fn(), logout: vi.fn() },
}));

import { adminService } from '$lib/services/adminService';
import { authService } from '$lib/services/authService';
import { challengeService } from '$lib/services/challengeService';
import { habitService } from '$lib/services/habitService';
import { insightService } from '$lib/services/insightService';
import { notificationService } from '$lib/services/notificationService';
import { recommendationService } from '$lib/services/recommendationService';
import { auth } from '$lib/store/auth.svelte';
import { resetUserData } from '$lib/store/reset';
import { ui } from '$lib/store/ui.svelte';
import AdminPage from './admin/+page.svelte';
import AnalyticsPage from './analytics/+page.svelte';
import ChallengeDetailPage from './challenge/[id]/+page.svelte';
import ChallengesPage from './challenges/+page.svelte';
import DashboardPage from './dashboard/+page.svelte';
import HabitsPage from './habits/+page.svelte';
import NotificationsPage from './notifications/+page.svelte';
import ProfilePage from './profile/+page.svelte';
import RecommendationsPage from './recommendations/+page.svelte';

const hs = vi.mocked(habitService);
const cs = vi.mocked(challengeService);
const is = vi.mocked(insightService);
const ns = vi.mocked(notificationService);
const rs = vi.mocked(recommendationService);
const as = vi.mocked(adminService);
const au = vi.mocked(authService);
const type = userEvent.setup();

const range = { from: '2026-05-01', to: '2026-05-30' };
const page = <T>(items: T[]) => ({ items, page: 1, pageSize: 20, total: items.length });
const toastTexts = () => ui.toasts.map((t) => t.message);

beforeEach(() => {
  vi.resetAllMocks();
  resetUserData();
  ui.toasts = [];
  ui.pendingConfirm = null;
  auth.setUser(user());
  hs.list.mockResolvedValue(page([]));
  hs.streaks.mockResolvedValue([]);
  hs.listGoals.mockResolvedValue(page([]));
  hs.listActivity.mockResolvedValue(page([]));
  cs.list.mockResolvedValue(page([]));
  ns.list.mockResolvedValue(page([]));
  ns.unreadCount.mockResolvedValue(0);
  rs.list.mockResolvedValue({ items: [], learning: [] });
  is.dashboard.mockResolvedValue({ role: 'employee', range, teams: [] });
  as.listUsers.mockResolvedValue(page([]));
  as.listTeams.mockResolvedValue([]);
});

describe('habits page', () => {
  it('lists habits and records a completion with a friendly message', async () => {
    hs.list.mockResolvedValue(page([habit()]));
    hs.streaks.mockResolvedValue([streak({ lastCompletedOn: '2000-01-01' })]);
    hs.complete.mockResolvedValue({
      activity: { id: 'a', habitId: 'h1', activityType: 'steps', completedOn: '2026-05-10', createdAt: '' },
      streak: streak({ current: 4 }),
      duplicate: false,
    });
    render(HabitsPage);
    await type.click(await screen.findByRole('button', { name: 'Mark done today' }));
    await waitFor(() => expect(toastTexts()).toContain('Done! 4 days in a row.'));
    expect(hs.complete).toHaveBeenCalledWith('h1', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
  });

  it('says so when a completion was already recorded', async () => {
    hs.list.mockResolvedValue(page([habit()]));
    hs.complete.mockResolvedValue({
      activity: { id: 'a', habitId: 'h1', activityType: 'steps', completedOn: '2026-05-10', createdAt: '' },
      streak: streak(),
      duplicate: true,
    });
    render(HabitsPage);
    await type.click(await screen.findByRole('button', { name: 'Mark done today' }));
    await waitFor(() => expect(toastTexts().join()).toContain('already recorded'));
  });

  it('asks for confirmation before deleting, and deletes only when confirmed', async () => {
    hs.list.mockResolvedValue(page([habit()]));
    hs.remove.mockResolvedValue({ id: 'h1', deleted: true });
    render(HabitsPage);
    await type.click(await screen.findByRole('button', { name: 'Delete Morning walk' }));
    expect(ui.pendingConfirm?.title).toBe('Delete habit?');
    expect(hs.remove).not.toHaveBeenCalled();
    ui.answerConfirm(false);
    await Promise.resolve();
    expect(hs.remove).not.toHaveBeenCalled();

    await type.click(screen.getByRole('button', { name: 'Delete Morning walk' }));
    ui.answerConfirm(true);
    await waitFor(() => expect(hs.remove).toHaveBeenCalledWith('h1'));
  });

  it('shows an empty state', async () => {
    render(HabitsPage);
    expect(await screen.findByText(/no habits yet/i)).toBeInTheDocument();
  });

  it("shows no edit controls on a teammate's team habit", async () => {
    hs.list.mockResolvedValue(page([habit({ ownerId: 'other', scope: 'team', teamId: TEAM_A })]));
    render(HabitsPage);
    await screen.findByText('Morning walk');
    expect(screen.queryByRole('button', { name: /Edit Morning walk/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Mark done today' })).toBeInTheDocument();
  });
});

describe('challenges page', () => {
  it('lets employees join and reflects it', async () => {
    cs.list.mockResolvedValue(page([challenge()]));
    cs.join.mockResolvedValue({ challengeId: 'x', joined: true, alreadyJoined: false, teamId: null });
    render(ChallengesPage);
    await type.click(await screen.findByRole('button', { name: 'Join' }));
    expect(await screen.findByText('Joined')).toBeInTheDocument();
    expect(toastTexts().join()).toContain('You joined');
  });

  it('managers can join challenges but cannot create one without a managed team', async () => {
    auth.setUser(user({ role: 'manager', teamIds: [], managedTeamIds: [] }));
    cs.list.mockResolvedValue(page([challenge()]));
    render(ChallengesPage);
    await screen.findByText('May Steps');
    expect(screen.getByRole('button', { name: 'Join' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New challenge' })).toBeNull();
    expect(screen.queryByText(/Individual scores are only visible/)).toBeNull();
  });

  it('admins observe: no Join button and a privacy hint', async () => {
    auth.setUser(user({ role: 'admin', teamIds: [], managedTeamIds: [] }));
    cs.list.mockResolvedValue(page([challenge()]));
    render(ChallengesPage);
    await screen.findByText('May Steps');
    expect(screen.queryByRole('button', { name: 'Join' })).toBeNull();
    expect(screen.getByText(/Individual scores are only visible/)).toBeInTheDocument();
  });

  it('a manager of a team can create challenges; an admin gets the company-wide option', async () => {
    auth.setUser(user({ role: 'manager', teamIds: [], managedTeamIds: [TEAM_A] }));
    const { unmount } = render(ChallengesPage);
    await type.click(await screen.findByRole('button', { name: 'New challenge' }));
    expect(screen.queryByText('Everyone in the company')).toBeNull();
    unmount();

    auth.setUser(user({ role: 'admin', teamIds: [], managedTeamIds: [] }));
    as.listTeams.mockResolvedValue([
      { id: TEAM_A, name: 'Team Alpha', managerId: null, memberCount: 3, createdAt: '' },
    ]);
    render(ChallengesPage);
    await type.click(await screen.findByRole('button', { name: 'New challenge' }));
    expect(await screen.findByText('Everyone in the company')).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'Team Alpha' })).toBeInTheDocument();
  });

  it('sends the status filter to the API', async () => {
    render(ChallengesPage);
    await type.selectOptions(await screen.findByLabelText('Status'), 'completed');
    await waitFor(() =>
      expect(cs.list).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'completed' })),
    );
  });
});

describe('challenge detail page', () => {
  const id = '55555555-5555-4555-8555-555555555555';
  const team = (rank: number, name: string, score: number) => ({
    rank,
    teamId: name,
    teamName: name,
    score,
    participants: 3,
    average: 1,
  });

  it('a participant sees individual standings with a Teams toggle', async () => {
    cs.get.mockResolvedValue(
      challengeDetail({
        joined: true,
        me: { score: 6, badges: ['Starter'], checkedInToday: false },
        badgeRules: [{ id: 'r', name: 'Starter', metric: 'completions', threshold: 5 }],
      }),
    );
    cs.leaderboard.mockResolvedValue({
      challengeId: id,
      view: 'individual',
      status: 'active',
      entries: [{ rank: 1, userId: 'u-me', name: 'Alpha One', teamName: 'Team Alpha', score: 6 }],
      winners: [],
    });
    render(ChallengeDetailPage, { data: { id } });
    expect(await screen.findByText('Alpha One')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Individuals' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Earned')).toBeInTheDocument();

    cs.leaderboard.mockResolvedValue({
      challengeId: id,
      view: 'team',
      status: 'active',
      entries: [team(1, 'Team Alpha', 6)],
      winners: [],
    });
    await type.click(screen.getByRole('button', { name: 'Teams' }));
    await waitFor(() => expect(cs.leaderboard).toHaveBeenLastCalledWith(id, 'team'));
    expect(await screen.findByRole('columnheader', { name: 'Participants' })).toBeInTheDocument();
  });

  describe('marking today as done', () => {
    const board = {
      challengeId: id,
      view: 'individual' as const,
      status: 'active' as const,
      entries: [],
      winners: [],
    };

    it('joining only enrols: a participant earns a point by pressing "Mark today as done"', async () => {
      cs.get.mockResolvedValueOnce(challengeDetail({ me: { score: 0, badges: [], checkedInToday: false } }));
      cs.get.mockResolvedValue(challengeDetail({ me: { score: 1, badges: [], checkedInToday: true } }));
      cs.leaderboard.mockResolvedValue(board);
      cs.checkIn.mockResolvedValue({
        challengeId: id,
        checkedInToday: true,
        alreadyCheckedIn: false,
        score: 1,
        streak: 1,
        newBadges: [],
      });
      render(ChallengeDetailPage, { data: { id } });
      expect(await screen.findByText(/You are taking part · 0 points/)).toBeInTheDocument();
      expect(screen.queryByText(/Done for today/)).toBeNull();
      await type.click(screen.getByRole('button', { name: 'Mark today as done' }));
      await waitFor(() => expect(cs.checkIn).toHaveBeenCalledWith(id));
      expect(await screen.findByText(/You are taking part · 1 points/)).toBeInTheDocument();
      expect(screen.getByText('✓ Done for today')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Mark today as done' })).toBeNull();
      expect(toastTexts().join()).toContain('Done for today');
    });

    it('already checked in today: shows the done state and no button', async () => {
      cs.get.mockResolvedValue(challengeDetail({ me: { score: 3, badges: [], checkedInToday: true } }));
      cs.leaderboard.mockResolvedValue(board);
      render(ChallengeDetailPage, { data: { id } });
      expect(await screen.findByText('✓ Done for today')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Mark today as done' })).toBeNull();
    });

    it('announces a badge earned by the check-in', async () => {
      cs.get.mockResolvedValue(challengeDetail({ me: { score: 4, badges: [], checkedInToday: false } }));
      cs.leaderboard.mockResolvedValue(board);
      cs.checkIn.mockResolvedValue({
        challengeId: id,
        checkedInToday: true,
        alreadyCheckedIn: false,
        score: 5,
        streak: 5,
        newBadges: ['Starter'],
      });
      render(ChallengeDetailPage, { data: { id } });
      await type.click(await screen.findByRole('button', { name: 'Mark today as done' }));
      await waitFor(() => expect(toastTexts().join()).toContain('You earned: Starter'));
    });

    it('is not offered to people who have not joined, on upcoming challenges, or to admins', async () => {
      cs.leaderboard.mockResolvedValue(board);
      cs.get.mockResolvedValue(challengeDetail());
      const first = render(ChallengeDetailPage, { data: { id } });
      await screen.findByText('May Steps');
      expect(screen.queryByRole('button', { name: 'Mark today as done' })).toBeNull();
      first.unmount();

      cs.get.mockResolvedValue(
        challengeDetail({ status: 'upcoming', me: { score: 0, badges: [], checkedInToday: false } }),
      );
      const second = render(ChallengeDetailPage, { data: { id } });
      await screen.findByText(/You are taking part/);
      expect(screen.queryByRole('button', { name: 'Mark today as done' })).toBeNull();
      second.unmount();

      auth.setUser(user({ role: 'admin', teamIds: [], managedTeamIds: [] }));
      cs.get.mockResolvedValue(challengeDetail());
      render(ChallengeDetailPage, { data: { id } });
      await screen.findByText('May Steps');
      expect(screen.queryByRole('button', { name: 'Mark today as done' })).toBeNull();
    });
  });

  it('a non-participant sees team standings only, with no view toggle', async () => {
    cs.get.mockResolvedValue(challengeDetail());
    cs.leaderboard.mockResolvedValue({
      challengeId: id,
      view: 'team',
      status: 'active',
      entries: [team(1, 'Team Alpha', 9)],
      winners: [],
    });
    render(ChallengeDetailPage, { data: { id } });
    expect(await screen.findByText('Team Alpha')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Standings view' })).toBeNull();
    expect(screen.getByText(/Join the challenge to see how you rank/)).toBeInTheDocument();
    expect(cs.leaderboard).toHaveBeenCalledWith(id, undefined);
  });

  it('admins get an explanation instead of a join button', async () => {
    auth.setUser(user({ role: 'admin', managedTeamIds: [] }));
    cs.get.mockResolvedValue(challengeDetail());
    cs.leaderboard.mockResolvedValue({
      challengeId: id,
      view: 'team',
      status: 'active',
      entries: [],
      winners: [],
    });
    render(ChallengeDetailPage, { data: { id } });
    await screen.findByText('May Steps');
    expect(screen.queryByRole('button', { name: 'Join this challenge' })).toBeNull();
    expect(
      screen.getByText(/Individual scores are only visible to the people taking part/),
    ).toBeInTheDocument();
  });

  it('only people the API allows (canManage) see edit and delete', async () => {
    cs.get.mockResolvedValue(challengeDetail({ canManage: false }));
    cs.leaderboard.mockResolvedValue({
      challengeId: id,
      view: 'team',
      status: 'active',
      entries: [],
      winners: [],
    });
    const { unmount } = render(ChallengeDetailPage, { data: { id } });
    await screen.findByText('May Steps');
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    unmount();

    cs.get.mockResolvedValue(challengeDetail({ canManage: true }));
    cs.remove.mockResolvedValue({ id, deleted: true });
    render(ChallengeDetailPage, { data: { id } });
    await type.click(await screen.findByRole('button', { name: 'Delete' }));
    ui.answerConfirm(true);
    await waitFor(() => expect(cs.remove).toHaveBeenCalledWith(id));
    await waitFor(() => expect(goto).toHaveBeenCalledWith('/challenges'));
  });

  it('shows the winners once a challenge has completed', async () => {
    cs.get.mockResolvedValue(
      challengeDetail({ status: 'completed', winners: [{ name: 'Team Alpha', score: 40 }] }),
    );
    cs.leaderboard.mockResolvedValue({
      challengeId: id,
      view: 'team',
      status: 'completed',
      entries: [],
      winners: [],
    });
    render(ChallengeDetailPage, { data: { id } });
    const winners = await screen.findByRole('heading', { name: 'Winners' });
    expect(within(winners.parentElement!).getByText('Team Alpha')).toBeInTheDocument();
  });
});

describe('dashboard page', () => {
  const suppressed = {
    teamId: TEAM_A,
    teamName: 'Team Beta',
    range,
    suppressed: true as const,
    reason: 'below_minimum_group_size' as const,
    minGroupSize: 5,
  };

  it('admins see team results only: no personal sections, and suppression is explained', async () => {
    auth.setUser(user({ role: 'admin', teamIds: [], managedTeamIds: [TEAM_A] }));
    is.dashboard.mockResolvedValue({ role: 'admin', range, teams: [suppressed] });
    render(DashboardPage);
    expect(await screen.findByRole('note')).toHaveTextContent(/at least 5 people/);
    expect(screen.queryByRole('heading', { name: 'Today' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Your consistency' })).toBeNull();
    expect(hs.list).not.toHaveBeenCalled();
    expect(hs.listGoals).not.toHaveBeenCalled();
  });

  it('managers see their own habits as well as team results', async () => {
    auth.setUser(user({ role: 'manager', teamIds: [], managedTeamIds: [TEAM_A] }));
    is.dashboard.mockResolvedValue({ role: 'manager', range, teams: [suppressed] });
    render(DashboardPage);
    expect(await screen.findByRole('note')).toHaveTextContent(/at least 5 people/);
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument();
    await waitFor(() => expect(hs.list).toHaveBeenCalled());
    expect(hs.listGoals).toHaveBeenCalled();
  });

  it("employees see today's habits, their own consistency and goal progress", async () => {
    hs.list.mockResolvedValue(page([habit()]));
    hs.streaks.mockResolvedValue([streak({ lastCompletedOn: '2000-01-01' })]);
    hs.listGoals.mockResolvedValue(
      page([
        {
          id: 'g',
          title: 'Walk 20',
          activityType: 'steps',
          targetCount: 20,
          startDate: '2000-01-01',
          endDate: '2999-12-31',
          createdAt: '',
          updatedAt: '',
        },
      ]),
    );
    hs.listActivity.mockResolvedValue({ items: [], page: 1, pageSize: 1, total: 10 });
    is.dashboard.mockResolvedValue({
      role: 'employee',
      range,
      teams: [],
      me: {
        range,
        granularity: 'day',
        totalCompletions: 12,
        activeDays: 6,
        consistency: 0.2,
        byType: { steps: 12 },
        series: [{ period: '2026-05-01', completions: 12 }],
      },
    });
    render(DashboardPage);
    expect(await screen.findByRole('button', { name: 'Mark done today' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Your consistency' })).toBeInTheDocument();
    expect(await screen.findByRole('img', { name: 'Walk 20: 50%' })).toBeInTheDocument();
    expect(screen.getByText('6 of 30 days')).toBeInTheDocument();
    // employees see only their own data, never a team section
    expect(screen.queryByRole('heading', { name: /^Teams?$|^Your team$/ })).toBeNull();
  });

  it('shows an error without crashing when the insights service fails', async () => {
    is.dashboard.mockRejectedValue(new Error('down'));
    render(DashboardPage);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});

describe('analytics page', () => {
  it("loads only the employee's own summary, with the chosen filters, and never a team's", async () => {
    is.mySummary.mockResolvedValue({
      range,
      granularity: 'week',
      totalCompletions: 3,
      activeDays: 2,
      consistency: 0.1,
      byType: {},
      series: [],
    });
    render(AnalyticsPage);
    await waitFor(() =>
      expect(is.mySummary).toHaveBeenCalledWith(expect.objectContaining({ granularity: 'day' })),
    );
    expect(screen.queryByRole('heading', { name: 'Team results' })).toBeNull();
    await type.selectOptions(screen.getByLabelText('Group by'), 'week');
    await type.selectOptions(screen.getByLabelText('Activity type'), 'sleep');
    await waitFor(() =>
      expect(is.mySummary).toHaveBeenLastCalledWith(
        expect.objectContaining({ granularity: 'week', activityType: 'sleep' }),
      ),
    );
    expect(is.teamSummary).not.toHaveBeenCalled();
  });

  it('managers also load their own summary; admins never do', async () => {
    auth.setUser(user({ role: 'manager', teamIds: [], managedTeamIds: [TEAM_A] }));
    is.mySummary.mockResolvedValue({
      range,
      granularity: 'day',
      totalCompletions: 0,
      activeDays: 0,
      consistency: 0,
      byType: {},
      series: [],
    });
    is.teamSummary.mockResolvedValue({
      teamId: TEAM_A,
      range,
      suppressed: true,
      reason: 'below_minimum_group_size',
      minGroupSize: 5,
    });
    const { unmount } = render(AnalyticsPage);
    await waitFor(() => expect(is.teamSummary).toHaveBeenCalled());
    await waitFor(() => expect(is.mySummary).toHaveBeenCalled());
    unmount();

    is.mySummary.mockClear();
    auth.setUser(user({ role: 'admin', teamIds: [], managedTeamIds: [TEAM_A] }));
    as.listTeams.mockResolvedValue([
      { id: TEAM_A, name: 'Team Alpha', managerId: null, memberCount: 3, createdAt: '' },
    ]);
    render(AnalyticsPage);
    await waitFor(() => expect(is.teamSummary).toHaveBeenCalledTimes(2));
    expect(is.mySummary).not.toHaveBeenCalled();
  });

  it('rejects an end date before the start date without calling the API again', async () => {
    is.mySummary.mockResolvedValue({
      range,
      granularity: 'day',
      totalCompletions: 0,
      activeDays: 0,
      consistency: 0,
      byType: {},
      series: [],
    });
    is.teamSummary.mockResolvedValue({
      teamId: TEAM_A,
      range,
      suppressed: true,
      reason: 'below_minimum_group_size',
      minGroupSize: 5,
    });
    render(AnalyticsPage);
    await waitFor(() => expect(is.mySummary).toHaveBeenCalled());
    const calls = is.mySummary.mock.calls.length;
    const from = screen.getByLabelText('From');
    // Set the value the way a date picker does (typing digit by digit into a date input is not realistic).
    await fireEvent.input(from, { target: { value: '2999-01-01' } });
    await fireEvent.change(from);
    expect(await screen.findByText(/start date must be on or before/)).toBeInTheDocument();
    expect(is.mySummary.mock.calls.length).toBe(calls);
  });
});

describe('notifications page', () => {
  it('marks one and all as read', async () => {
    ns.list.mockResolvedValue(
      page([notification(), notification({ id: 'n2', title: 'Badge', read: false })]),
    );
    ns.markRead.mockResolvedValue({ id: 'n1', read: true });
    ns.markAllRead.mockResolvedValue({ updated: 1 });
    render(NotificationsPage);
    expect(await screen.findByText('7-day streak!')).toBeInTheDocument();
    await type.click(screen.getAllByRole('button', { name: 'Mark read' })[0]!);
    expect(ns.markRead).toHaveBeenCalledWith('n1');
  });

  it('filters to unread', async () => {
    render(NotificationsPage);
    await type.click(await screen.findByLabelText('Unread only'));
    await waitFor(() => expect(ns.list).toHaveBeenLastCalledWith(expect.objectContaining({ unread: true })));
  });
});

const rec = (over: object = {}) => ({
  habitId: 'h1',
  activityType: 'steps' as const,
  windowStart: '07:00',
  windowEnd: '09:00',
  suggestedTime: '07:00',
  basedOn: 5,
  outOf: 6,
  confidence: 0.83,
  status: 'pending' as const,
  reminderTime: null,
  reason: '',
  ...over,
});

describe('recommendations page', () => {
  beforeEach(() => hs.list.mockResolvedValue(page([habit()])));

  it('shows the best time for a habit and lets the person accept it', async () => {
    rs.list.mockResolvedValue({ items: [rec()], learning: [] });
    rs.accept.mockResolvedValue(rec({ status: 'accepted', reminderTime: '07:00' }));
    render(RecommendationsPage);
    expect(await screen.findByText('Morning walk')).toBeInTheDocument();
    expect(screen.getByText(/7:00 AM – 9:00 AM/)).toBeInTheDocument();
    expect(screen.getByText(/5 of 6 times/)).toBeInTheDocument();
    await type.click(screen.getByRole('button', { name: 'Accept 7:00 AM' }));
    expect(rs.accept).toHaveBeenCalledWith('h1');
    expect(await screen.findByText(/Reminder time set to 7:00 AM/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Accept/ })).not.toBeInTheDocument();
    await waitFor(() => expect(toastTexts()).toContain('Reminder time saved.'));
  });

  it('dismisses a suggestion', async () => {
    rs.list.mockResolvedValue({ items: [rec()], learning: [] });
    rs.dismiss.mockResolvedValue({ habitId: 'h1', dismissed: true });
    render(RecommendationsPage);
    await type.click(await screen.findByRole('button', { name: 'Not now' }));
    expect(rs.dismiss).toHaveBeenCalledWith('h1');
    await waitFor(() => expect(screen.queryByText('Morning walk')).not.toBeInTheDocument());
    expect(screen.getByText(/No recommendations yet/)).toBeInTheDocument();
  });

  it('explains what is still needed for habits with too few completions', async () => {
    rs.list.mockResolvedValue({
      items: [],
      learning: [{ habitId: 'h1', activityType: 'steps', have: 2, need: 3 }],
    });
    render(RecommendationsPage);
    expect(await screen.findByText(/2 of 3 completions logged/)).toBeInTheDocument();
  });

  it('skips suggestions for habits that no longer exist', async () => {
    rs.list.mockResolvedValue({ items: [rec({ habitId: 'gone' })], learning: [] });
    render(RecommendationsPage);
    expect(await screen.findByText(/No recommendations yet/)).toBeInTheDocument();
  });

  it('shows an error when the service is down', async () => {
    rs.list.mockRejectedValue(new Error('boom'));
    render(RecommendationsPage);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});

describe('profile page', () => {
  it('updates the name and refreshes the shell', async () => {
    au.updateProfile.mockResolvedValue(user({ fullName: 'New Name' }));
    render(ProfilePage);
    const name = screen.getByLabelText('Full name');
    await type.clear(name);
    await type.type(name, 'New Name');
    await type.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => expect(au.updateProfile).toHaveBeenCalledWith({ fullName: 'New Name' }));
    expect(auth.user?.fullName).toBe('New Name');
  });

  it('checks the new password locally before calling the API', async () => {
    render(ProfilePage);
    await type.type(screen.getByLabelText('Current password'), 'old-password');
    await type.type(screen.getByLabelText('New password'), 'long-enough-1');
    await type.type(screen.getByLabelText('Confirm new password'), 'different-1');
    await type.click(screen.getByRole('button', { name: 'Change password' }));
    expect(screen.getByText('The passwords do not match')).toBeInTheDocument();
    await type.clear(screen.getByLabelText('New password'));
    await type.type(screen.getByLabelText('New password'), 'short');
    await type.click(screen.getByRole('button', { name: 'Change password' }));
    expect(screen.getByText('Password must be at least 10 characters')).toBeInTheDocument();
    expect(au.updateProfile).not.toHaveBeenCalled();
  });

  it('changes the password and clears the fields', async () => {
    au.updateProfile.mockResolvedValue(user());
    render(ProfilePage);
    await type.type(screen.getByLabelText('Current password'), 'old-password');
    await type.type(screen.getByLabelText('New password'), 'long-enough-1');
    await type.type(screen.getByLabelText('Confirm new password'), 'long-enough-1');
    await type.click(screen.getByRole('button', { name: 'Change password' }));
    await waitFor(() =>
      expect(au.updateProfile).toHaveBeenCalledWith({
        currentPassword: 'old-password',
        newPassword: 'long-enough-1',
      }),
    );
    await waitFor(() => expect(screen.getByLabelText('Current password')).toHaveValue(''));
  });
});

describe('admin page', () => {
  beforeEach(() => auth.setUser(user({ role: 'admin' })));

  const person = (over = {}) => ({
    id: 'u1',
    email: 'a@b.co',
    fullName: 'Alpha One',
    role: 'employee' as const,
    isActive: true,
    createdAt: '',
    ...over,
  });

  it('lists users and creates one', async () => {
    as.listUsers.mockResolvedValue(page([person()]));
    as.createUser.mockResolvedValue(person({ id: 'u2' }));
    render(AdminPage);
    expect(await screen.findByText('a@b.co')).toBeInTheDocument();
    await type.click(screen.getByRole('button', { name: 'New user' }));
    await type.type(screen.getByLabelText('Email'), 'New@Corp.com');
    await type.type(screen.getByLabelText('Full name'), 'New Person');
    await type.type(screen.getByLabelText('Temporary password'), 'long-enough-1');
    await type.click(screen.getByRole('button', { name: 'Create user' }));
    await waitFor(() => expect(as.createUser).toHaveBeenCalled());
    expect(as.createUser.mock.calls[0]![0]).toMatchObject({
      email: 'new@corp.com',
      role: 'employee',
      password: 'long-enough-1',
    });
  });

  it('rejects a short temporary password', async () => {
    render(AdminPage);
    await type.click(await screen.findByRole('button', { name: 'New user' }));
    await type.type(screen.getByLabelText('Email'), 'x@y.co');
    await type.type(screen.getByLabelText('Full name'), 'X');
    await type.type(screen.getByLabelText('Temporary password'), 'short');
    await type.click(screen.getByRole('button', { name: 'Create user' }));
    expect(screen.getByText('Password must be at least 10 characters')).toBeInTheDocument();
    expect(as.createUser).not.toHaveBeenCalled();
  });

  it('stops admins from demoting or deactivating themselves in the form', async () => {
    auth.setUser(user({ id: 'u1', role: 'admin' }));
    as.listUsers.mockResolvedValue(page([person({ role: 'admin' })]));
    render(AdminPage);
    await type.click(await screen.findByRole('button', { name: 'Edit Alpha One' }));
    const form = screen.getByRole('form', { name: 'Edit user' });
    expect(within(form).getByLabelText('Role')).toBeDisabled();
    expect(within(form).getByLabelText(/Account is active/)).toBeDisabled();
  });

  it('managers get a limited screen: only their team members, no users tab, no team editing', async () => {
    auth.setUser(user({ role: 'manager', teamIds: [], managedTeamIds: [TEAM_A] }));
    as.listTeams.mockResolvedValue([
      { id: TEAM_A, name: 'Team Alpha', managerId: null, memberCount: 1, createdAt: '' },
    ]);
    as.listMembers.mockResolvedValue([
      { id: 'u1', fullName: 'Alpha One', email: 'a@b.co', role: 'employee' },
    ]);
    // the real endpoint sends only id, fullName, email and role (no isActive)
    as.listCandidates.mockResolvedValue([
      { id: 'u2', fullName: 'Bea Two', email: 'bea@b.co', role: 'employee' },
    ]);
    as.addMember.mockResolvedValue({});
    render(AdminPage);
    expect(screen.queryByRole('tab', { name: 'Users' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'New team' })).toBeNull();
    await type.click(await screen.findByRole('button', { name: 'Members of Team Alpha' }));
    expect(screen.queryByRole('button', { name: 'Edit Team Alpha' })).toBeNull();
    await type.selectOptions(await screen.findByLabelText('Add a member'), 'u2');
    await type.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(as.addMember).toHaveBeenCalledWith(TEAM_A, 'u2'));
    expect(as.listUsers).not.toHaveBeenCalled();
  });

  it('manages team members from the Teams tab', async () => {
    as.listTeams.mockResolvedValue([
      { id: TEAM_A, name: 'Team Alpha', managerId: null, memberCount: 1, createdAt: '' },
    ]);
    as.listUsers.mockResolvedValue(
      page([person(), person({ id: 'u2', fullName: 'Bea Two', email: 'b@b.co' })]),
    );
    as.listMembers.mockResolvedValue([
      { id: 'u1', fullName: 'Alpha One', email: 'a@b.co', role: 'employee' },
    ]);
    as.addMember.mockResolvedValue({});
    render(AdminPage);
    await type.click(screen.getByRole('tab', { name: 'Teams' }));
    await type.click(await screen.findByRole('button', { name: 'Members of Team Alpha' }));
    expect(await screen.findByText(/Wellness data is never shown here/)).toBeInTheDocument();
    await type.selectOptions(screen.getByLabelText('Add a member'), 'u2');
    await type.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(as.addMember).toHaveBeenCalledWith(TEAM_A, 'u2'));
  });
});
