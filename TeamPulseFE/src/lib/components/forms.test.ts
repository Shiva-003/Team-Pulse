import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '$lib/services/apiClient';
import { ui } from '$lib/store/ui.svelte';
import type { TeamSummary } from '$lib/types/analytics';
import { goal, habit, TEAM_A } from '../../test-utils/fixtures';
import ChallengeForm from './ChallengeForm.svelte';
import ConfirmDialog from './ConfirmDialog.svelte';
import GoalCard from './GoalCard.svelte';
import GoalForm from './GoalForm.svelte';
import HabitCard from './HabitCard.svelte';
import HabitForm from './HabitForm.svelte';
import Pager from './Pager.svelte';
import TeamSummaryPanel from './TeamSummaryPanel.svelte';
import TypeBreakdown from './TypeBreakdown.svelte';

const teams = [{ id: TEAM_A, name: 'Team Alpha' }];
const type = userEvent.setup();

beforeEach(() => vi.clearAllMocks());

describe('HabitForm', () => {
  it('shows validation messages and does not submit an invalid habit', async () => {
    const onsave = vi.fn();
    render(HabitForm, { teams, onsave, oncancel: vi.fn() });
    await type.click(screen.getByRole('button', { name: 'Save habit' }));
    expect(screen.getByText('Enter a title')).toBeInTheDocument();
    expect(onsave).not.toHaveBeenCalled();
  });

  it('creates a private habit by default', async () => {
    const onsave = vi.fn().mockResolvedValue(undefined);
    render(HabitForm, { teams, onsave, oncancel: vi.fn() });
    await type.type(screen.getByLabelText('Title'), '  Drink water ');
    await type.selectOptions(screen.getByLabelText('Activity type'), 'hydration');
    await type.click(screen.getByRole('button', { name: 'Save habit' }));
    await waitFor(() => expect(onsave).toHaveBeenCalledOnce());
    expect(onsave.mock.calls[0]![0]).toMatchObject({
      title: 'Drink water',
      activityType: 'hydration',
      scope: 'private',
    });
  });

  it('a team habit carries the chosen team', async () => {
    const onsave = vi.fn().mockResolvedValue(undefined);
    render(HabitForm, { teams, onsave, oncancel: vi.fn() });
    await type.type(screen.getByLabelText('Title'), 'Stretch');
    await type.selectOptions(screen.getByLabelText('Activity type'), 'exercise');
    await type.click(screen.getByLabelText(/My team/));
    await type.click(screen.getByRole('button', { name: 'Save habit' }));
    await waitFor(() => expect(onsave).toHaveBeenCalled());
    expect(onsave.mock.calls[0]![0]).toMatchObject({ scope: 'team', teamId: TEAM_A });
  });

  it('team sharing is unavailable without a team', () => {
    render(HabitForm, { teams: [], onsave: vi.fn(), oncancel: vi.fn() });
    expect(screen.getByLabelText(/My team/)).toBeDisabled();
  });

  it('editing locks visibility and offers pause', () => {
    render(HabitForm, {
      habit: habit({ scope: 'team', teamId: TEAM_A }),
      teams,
      onsave: vi.fn(),
      oncancel: vi.fn(),
    });
    expect(screen.getByLabelText(/Only me/)).toBeDisabled();
    expect(screen.getByText(/cannot be changed after/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Active/)).toBeChecked();
  });

  it('shows the server message when saving fails', async () => {
    const onsave = vi
      .fn()
      .mockRejectedValue(new ApiError('You are not a member of that team', 403, 'FORBIDDEN'));
    render(HabitForm, { teams, onsave, oncancel: vi.fn() });
    await type.type(screen.getByLabelText('Title'), 'x');
    await type.selectOptions(screen.getByLabelText('Activity type'), 'sleep');
    await type.click(screen.getByRole('button', { name: 'Save habit' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('You are not a member of that team');
  });
});

describe('GoalForm', () => {
  it('rejects an end date before the start date', async () => {
    const onsave = vi.fn();
    render(GoalForm, {
      goal: goal({ startDate: '2026-03-10', endDate: '2026-03-20' }),
      onsave,
      oncancel: vi.fn(),
    });
    const end = screen.getByLabelText('End date');
    await type.clear(end);
    await type.type(end, '2026-03-01');
    await type.click(screen.getByRole('button', { name: 'Save goal' }));
    expect(screen.getByText('End date must be on or after the start date')).toBeInTheDocument();
    expect(onsave).not.toHaveBeenCalled();
  });

  it('rejects an empty target and saves a valid goal', async () => {
    const onsave = vi.fn().mockResolvedValue(undefined);
    render(GoalForm, { onsave, oncancel: vi.fn() });
    await type.type(screen.getByLabelText('Title'), 'Walk more');
    await type.clear(screen.getByLabelText(/Target/));
    await type.click(screen.getByRole('button', { name: 'Save goal' }));
    expect(screen.getByText('Enter a number')).toBeInTheDocument();
    await type.type(screen.getByLabelText(/Target/), '12');
    await type.click(screen.getByRole('button', { name: 'Save goal' }));
    await waitFor(() => expect(onsave).toHaveBeenCalled());
    expect(onsave.mock.calls[0]![0]).toMatchObject({
      title: 'Walk more',
      targetCount: 12,
      activityType: null,
    });
  });
});

describe('ChallengeForm', () => {
  it('lets admins pick company-wide, but managers must choose one of their teams', async () => {
    const { unmount } = render(ChallengeForm, {
      teams,
      allowCompanyWide: true,
      onsave: vi.fn(),
      oncancel: vi.fn(),
    });
    expect(
      within(screen.getByLabelText('Who can take part')).getByText('Everyone in the company'),
    ).toBeInTheDocument();
    unmount();
    render(ChallengeForm, { teams, allowCompanyWide: false, onsave: vi.fn(), oncancel: vi.fn() });
    expect(screen.queryByText('Everyone in the company')).toBeNull();
    expect(screen.getByLabelText('Who can take part')).toHaveValue(TEAM_A);
  });

  it('submits dates, team and badges', async () => {
    const onsave = vi.fn().mockResolvedValue(undefined);
    render(ChallengeForm, { teams, allowCompanyWide: false, onsave, oncancel: vi.fn() });
    await type.type(screen.getByLabelText('Title'), 'Summer steps');
    await type.click(screen.getByRole('button', { name: 'Add a badge' }));
    await type.type(screen.getByLabelText('Badge 1 name'), 'Starter');
    await type.click(screen.getByRole('button', { name: 'Create challenge' }));
    await waitFor(() => expect(onsave).toHaveBeenCalled());
    expect(onsave.mock.calls[0]![0]).toMatchObject({
      title: 'Summer steps',
      teamId: TEAM_A,
      badgeRules: [{ name: 'Starter', metric: 'completions', threshold: 5 }],
    });
  });

  it('flags duplicate badge names', async () => {
    const onsave = vi.fn();
    render(ChallengeForm, { teams, allowCompanyWide: true, onsave, oncancel: vi.fn() });
    await type.type(screen.getByLabelText('Title'), 'Dupes');
    for (const n of [1, 2]) {
      await type.click(screen.getByRole('button', { name: 'Add a badge' }));
      await type.type(screen.getByLabelText(`Badge ${n} name`), 'Gold');
    }
    await type.click(screen.getByRole('button', { name: 'Create challenge' }));
    expect(screen.getByText('Badge names must be unique')).toBeInTheDocument();
    expect(onsave).not.toHaveBeenCalled();
  });
});

describe('TeamSummaryPanel (privacy)', () => {
  const range = { from: '2026-03-01', to: '2026-03-30' };

  it('shows only an explanation, and no numbers, for a suppressed team', () => {
    const summary: TeamSummary = {
      teamId: 't',
      teamName: 'Team Beta',
      range,
      suppressed: true,
      reason: 'below_minimum_group_size',
      minGroupSize: 5,
    };
    render(TeamSummaryPanel, { summary });
    expect(screen.getByRole('note')).toHaveTextContent(/at least 5 people/);
    expect(screen.queryByText('Total completions')).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('says there is no activity yet (not "hidden") when the minimum group size is 1', () => {
    const summary: TeamSummary = {
      teamId: 't',
      teamName: 'Team Beta',
      range,
      suppressed: true,
      reason: 'below_minimum_group_size',
      minGroupSize: 1,
    };
    render(TeamSummaryPanel, { summary });
    expect(screen.getByRole('note')).toHaveTextContent(/No activity has been logged/);
    expect(screen.queryByText(/hidden until/)).toBeNull();
  });

  it('shows aggregates for a released team, never individual names', () => {
    const summary: TeamSummary = {
      teamId: 't',
      teamName: 'Team Alpha',
      range,
      suppressed: false,
      granularity: 'day',
      contributors: 6,
      totalCompletions: 42,
      averageCompletionsPerContributor: 7,
      byType: { steps: 30, sleep: 12 },
      series: [{ period: '2026-03-01', completions: 42 }],
    };
    render(TeamSummaryPanel, { summary });
    const total = screen.getByText('Total completions').parentElement!;
    expect(within(total).getByText('42')).toBeInTheDocument();
    expect(screen.getByText('People contributing')).toBeInTheDocument();
    expect(screen.getByText('Steps')).toBeInTheDocument();
  });
});

describe('small components', () => {
  it('TypeBreakdown orders types by count and hides zero rows', () => {
    render(TypeBreakdown, { byType: { sleep: 2, steps: 9, other: 0 } });
    const items = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(items[0]).toContain('Steps');
    expect(items[1]).toContain('Sleep');
    expect(items).toHaveLength(2);
  });

  it('Pager hides for one page and moves between pages', async () => {
    const onpage = vi.fn();
    const { unmount } = render(Pager, { page: 1, pageSize: 10, total: 10, onpage });
    expect(screen.queryByRole('navigation')).toBeNull();
    unmount();
    render(Pager, { page: 2, pageSize: 10, total: 25, onpage });
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
    await type.click(screen.getByRole('button', { name: 'Next' }));
    expect(onpage).toHaveBeenCalledWith(3);
    await type.click(screen.getByRole('button', { name: 'Previous' }));
    expect(onpage).toHaveBeenCalledWith(1);
  });

  it('GoalCard describes progress and reports edit/delete', async () => {
    const onedit = vi.fn();
    const ondelete = vi.fn();
    render(GoalCard, { goal: goal({ targetCount: 10 }), completed: 4, onedit, ondelete });
    expect(screen.getByRole('img', { name: /Walk 20 times: 40%/ })).toBeInTheDocument();
    await type.click(screen.getByRole('button', { name: 'Edit goal Walk 20 times' }));
    await type.click(screen.getByRole('button', { name: 'Delete goal Walk 20 times' }));
    expect(onedit).toHaveBeenCalled();
    expect(ondelete).toHaveBeenCalled();
  });

  it('HabitCard shows edit/delete only when allowed and disables "done" once done today', async () => {
    const { toDay } = await import('$lib/utils/date');
    const { unmount } = render(HabitCard, { habit: habit() });
    expect(screen.queryByRole('button', { name: /Edit/ })).toBeNull();
    unmount();
    render(HabitCard, {
      habit: habit(),
      canEdit: true,
      streak: { habitId: 'h1', current: 1, longest: 1, lastCompletedOn: toDay(), active: true },
    });
    expect(screen.getByRole('button', { name: /Edit Morning walk/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Done today ✓' })).toBeDisabled();
  });
});

describe('ConfirmDialog', () => {
  it('resolves true on confirm and false on cancel or Escape', async () => {
    render(ConfirmDialog);
    expect(screen.queryByRole('alertdialog')).toBeNull();

    let p = ui.confirm({ title: 'Delete?', message: 'Gone for good', confirmLabel: 'Delete' });
    expect(await screen.findByRole('alertdialog', { name: 'Delete?' })).toHaveTextContent('Gone for good');
    await type.click(screen.getByRole('button', { name: 'Delete' }));
    await expect(p).resolves.toBe(true);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());

    p = ui.confirm({ title: 'Again?', message: 'm' });
    await type.click(await screen.findByRole('button', { name: 'Cancel' }));
    await expect(p).resolves.toBe(false);

    p = ui.confirm({ title: 'Esc?', message: 'm' });
    await screen.findByRole('alertdialog');
    await type.keyboard('{Escape}');
    await expect(p).resolves.toBe(false);
  });

  it('focuses the safe option (Cancel) when it opens', async () => {
    render(ConfirmDialog);
    void ui.confirm({ title: 'Sure?', message: 'm' });
    const cancel = await screen.findByRole('button', { name: 'Cancel' });
    await waitFor(() => expect(cancel).toHaveFocus());
    ui.answerConfirm(false);
  });
});
