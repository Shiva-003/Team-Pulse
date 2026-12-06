<script lang="ts">
  import Skeleton from '$lib/components/Skeleton.svelte';
  import { onMount } from 'svelte';
  import HabitCard from '$lib/components/HabitCard.svelte';
  import ProgressRing from '$lib/components/ProgressRing.svelte';
  import StatCard from '$lib/components/StatCard.svelte';
  import TeamSummaryPanel from '$lib/components/TeamSummaryPanel.svelte';
  import TrendChart from '$lib/components/TrendChart.svelte';
  import TypeBreakdown from '$lib/components/TypeBreakdown.svelte';
  import { auth } from '$lib/store/auth.svelte';
  import { challenges } from '$lib/store/challenges.svelte';
  import { habits } from '$lib/store/habits.svelte';
  import { insights } from '$lib/store/insights.svelte';
  import type { Habit } from '$lib/types/habit';
  import { daysBetween, formatRange, toDay } from '$lib/utils/date';
  import { formatPercent, pluralize } from '$lib/utils/formatters';
  import { canCompleteHabit, goalProgress } from '$lib/utils/habits';
  import { ROLE_LABEL, hasPersonalView } from '$lib/utils/role';
  import { toast } from '$lib/utils/toast';

  const user = $derived(auth.user!);
  const isEmployee = $derived(user.role === 'employee');
  const hasPersonal = $derived(hasPersonalView(user));
  const me = $derived(insights.dashboard?.me);
  const teams = $derived(insights.dashboard?.teams ?? []);

  const today = toDay();
  const activeHabits = $derived(habits.habits.filter((h) => canCompleteHabit(h, user)).slice(0, 4));
  const activeGoals = $derived.by(() => {
    const result = [];
    for (const goal of habits.goals) {
      const progress = goalProgress(goal, habits.goalCounts[goal.id] ?? 0, today);
      if (progress.state === 'active' || progress.state === 'achieved') result.push({ goal, progress });
      if (result.length === 4) break;
    }
    return result;
  });
  const bestStreak = $derived(Math.max(0, ...Object.values(habits.streaks).map((s) => s.current)));
  let busyId = $state<string | null>(null);

  onMount(() => {
    void insights.loadDashboard();
    void challenges.load({ status: 'active', pageSize: 3 });
    if (hasPersonal) {
      void habits.loadHabits();
      void habits.loadGoals();
    }
  });

  async function complete(habit: Habit) {
    busyId = habit.id;
    try {
      const { streak, duplicate } = await habits.complete(habit.id);
      if (duplicate) toast.info(`"${habit.title}" was already recorded today.`);
      else toast.success(streak.current > 1 ? `Done! ${streak.current} days in a row.` : 'Done! Recorded.');
      void insights.loadDashboard(); // refresh the charts
    } catch (err) {
      toast.fromError(err, 'Could not record that. Please try again.');
    } finally {
      busyId = null;
    }
  }
</script>

<svelte:head><title>Dashboard · TeamPulse</title></svelte:head>

<div class="page">
  <div class="page-header">
    <h1>Welcome, {user.fullName}</h1>
    <span class="chip">{ROLE_LABEL[user.role]}</span>
  </div>

  {#if insights.error}
    <p class="alert alert-error" role="alert">{insights.error}</p>
  {/if}

  {#if hasPersonal}
    <section class="card section" aria-labelledby="today-title">
      <div class="page-header">
        <h2 id="today-title">Today</h2>
        <a href="/habits">All habits</a>
      </div>
      {#if habits.error}
        <p class="alert alert-error" role="alert">{habits.error}</p>
      {:else if activeHabits.length === 0 && habits.loading}
        <Skeleton height="9rem" label="Loading your habits…" />
      {:else if activeHabits.length === 0}
        <p class="muted">
          No habits to track yet.
          <a href="/habits">Create your first habit</a>
        </p>
      {:else}
        <ul class="grid">
          {#each activeHabits as habit (habit.id)}
            <li>
              <HabitCard
                {habit}
                streak={habits.streaks[habit.id]}
                busy={busyId === habit.id}
                oncomplete={complete}
              />
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    {#if me}
      <section class="card section" aria-labelledby="me-title">
        <div class="page-header">
          <h2 id="me-title">Your consistency</h2>
          <span class="muted">{formatRange(me.range.from, me.range.to)}</span>
        </div>
        <div class="stats">
          <ProgressRing
            value={me.consistency}
            label="Active days"
            caption="{me.activeDays} of {daysBetween(me.range.from, me.range.to) + 1} days"
          />
          <StatCard label="Completions" value={me.totalCompletions} hint="in this period" />
          <StatCard
            label="Active days"
            value={me.activeDays}
            hint={formatPercent(me.consistency) + ' of days'}
          />
          <StatCard
            label="Current streak"
            value={pluralize(bestStreak, 'day')}
            hint="best across your habits"
          />
        </div>
        <TrendChart title="Your completions per day" series={me.series} />
        <TypeBreakdown byType={me.byType} />
      </section>
    {:else if insights.loading && !insights.dashboard}
      <Skeleton height="26rem" label="Loading your consistency…" />
    {/if}

    {#if activeGoals.length > 0}
      <section class="card section" aria-labelledby="goals-title">
        <div class="page-header">
          <h2 id="goals-title">Goals</h2>
          <a href="/habits">Manage goals</a>
        </div>
        <ul class="rings">
          {#each activeGoals as { goal, progress } (goal.id)}
            <li>
              <ProgressRing
                value={progress.ratio}
                label={goal.title}
                caption="{progress.completed} of {goal.targetCount}"
              />
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  {:else}
    <p class="hint">
      You see team-level results only. Figures appear for teams where enough people have logged activity, so
      nobody's personal data is exposed.
    </p>
  {/if}

  <!-- team results are for managers and admins only; employees see their own data above -->
  {#if !isEmployee}
    <section class="section" aria-labelledby="teams-title">
      <h2 id="teams-title">Teams</h2>
      {#if insights.loading && !insights.dashboard}
        <Skeleton height="16rem" label="Loading…" />
      {:else if teams.length === 0}
        <div class="card">
          <p class="muted">
            {user.role === 'manager' ? 'You do not manage a team yet.' : 'There are no teams yet.'} An administrator
            can set this up.
          </p>
        </div>
      {:else}
        {#each teams as summary (summary.teamId)}
          <TeamSummaryPanel {summary} />
        {/each}
      {/if}
    </section>
  {/if}

  <section class="card section" aria-labelledby="active-title">
    <div class="page-header">
      <h2 id="active-title">Active challenges</h2>
      <a href="/challenges">All challenges</a>
    </div>
    {#if challenges.items.length === 0}
      {#if challenges.loading}
        <Skeleton height="4rem" label="Loading…" />
      {:else}
        <p class="muted">No active challenges right now.</p>
      {/if}
    {:else}
      <ul class="plain">
        {#each challenges.items as c (c.id)}
          <li>
            <a href="/challenge/{c.id}">{c.title}</a>
            <span class="muted">· {pluralize(c.participantCount, 'participant')}</span>
            {#if c.joined}<span class="chip chip-success">Joined</span>{/if}
          </li>
        {/each}
      </ul>
    {/if}
  </section>
</div>

<style>
  .section {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
    gap: var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
    gap: var(--space-3);
    align-items: center;
  }
  .rings {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-5);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .plain {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
</style>
