<script lang="ts">
  import Skeleton from '$lib/components/Skeleton.svelte';
  import { onMount } from 'svelte';
  import FilterBar from '$lib/components/FilterBar.svelte';
  import ProgressRing from '$lib/components/ProgressRing.svelte';
  import StatCard from '$lib/components/StatCard.svelte';
  import TeamSummaryPanel from '$lib/components/TeamSummaryPanel.svelte';
  import TrendChart from '$lib/components/TrendChart.svelte';
  import TypeBreakdown from '$lib/components/TypeBreakdown.svelte';
  import { adminService } from '$lib/services/adminService';
  import { challengeService } from '$lib/services/challengeService';
  import { toApiError } from '$lib/services/apiClient';
  import { auth } from '$lib/store/auth.svelte';
  import { insights } from '$lib/store/insights.svelte';
  import type { Granularity } from '$lib/types/analytics';
  import type { Challenge, ChallengeStatus } from '$lib/types/challenge';
  import type { ActivityType } from '$lib/types/common';
  import { addDays, daysBetween, formatRange, toDay } from '$lib/utils/date';
  import { formatPercent, pluralize } from '$lib/utils/formatters';
  import { hasPersonalView } from '$lib/utils/role';
  import { allMyTeams, managedTeams, type TeamOption } from '$lib/utils/teams';

  const MAX_DAYS = 366;
  const user = $derived(auth.user!);
  const hasPersonal = $derived(hasPersonalView(user));
  /** Team results are for managers and admins. Employees only see their own analytics. */
  const showTeams = $derived(user.role !== 'employee');

  let from = $state(addDays(toDay(), -29));
  let to = $state(toDay());
  let activityType = $state<ActivityType | ''>('');
  let granularity = $state<Granularity>('day');
  let rangeError = $state<string | null>(null);

  let teamOptions = $state<TeamOption[]>([]);
  let selectedTeam = $state('');

  let challengeStatus = $state<ChallengeStatus | ''>('');
  let challengeList = $state<Challenge[]>([]);
  let challengeError = $state<string | null>(null);

  const query = () => ({
    from,
    to,
    activityType: activityType || undefined,
    granularity,
  });

  function validRange(): boolean {
    // dates may be cleared, so use the last 30 days
    if (!to) to = toDay();
    if (!from) from = addDays(to, -29);
    if (from > to) rangeError = 'The start date must be on or before the end date.';
    else if (daysBetween(from, to) + 1 > MAX_DAYS) rangeError = `Choose a range of at most ${MAX_DAYS} days.`;
    else rangeError = null;
    return rangeError === null;
  }

  async function refresh() {
    if (!validRange()) return;
    const jobs: Promise<void>[] = [];
    if (hasPersonal) jobs.push(insights.loadMine(query()));
    if (selectedTeam) jobs.push(insights.loadTeam(selectedTeam, query()));
    await Promise.all(jobs);
  }

  async function loadChallenges() {
    challengeError = null;
    try {
      challengeList = (await challengeService.list({ status: challengeStatus || undefined, pageSize: 50 }))
        .items;
    } catch (err) {
      challengeError = toApiError(err).message;
    }
  }

  onMount(async () => {
    if (user.role === 'admin') {
      try {
        teamOptions = (await adminService.listTeams()).map((t) => ({ id: t.id, name: t.name }));
      } catch {
        teamOptions = allMyTeams(user);
      }
    } else if (showTeams) {
      // managers see the teams they manage
      teamOptions = managedTeams(user);
    }
    // employees get no team list: they only see their own analytics
    selectedTeam = teamOptions[0]?.id ?? '';
    void loadChallenges();
    await refresh();
  });

  const teamName = $derived(teamOptions.find((t) => t.id === selectedTeam)?.name);
</script>

<svelte:head><title>Analytics · TeamPulse</title></svelte:head>

<div class="page">
  <div class="page-header"><h1>Analytics</h1></div>

  <section class="card filters" aria-label="Analytics filters">
    <FilterBar showDates bind:from bind:to bind:activityType onchange={refresh}>
      {#snippet extra()}
        <div class="field">
          <label for="a-gran">Group by</label>
          <select id="a-gran" class="input" bind:value={granularity} onchange={refresh}>
            <option value="day">Day</option>
            <option value="week">Week</option>
            <option value="month">Month</option>
          </select>
        </div>
      {/snippet}
    </FilterBar>
    {#if rangeError}<p class="field-error" role="alert">{rangeError}</p>{/if}
  </section>

  {#if insights.error}<p class="alert alert-error" role="alert">{insights.error}</p>{/if}

  {#if hasPersonal}
    <section class="card section" aria-labelledby="mine-title">
      <h2 id="mine-title">Your activity</h2>
      {#if insights.mine}
        {@const me = insights.mine}
        <p class="muted">{formatRange(me.range.from, me.range.to)}</p>
        <div class="stats">
          <ProgressRing
            value={me.consistency}
            label="Active days"
            caption="{me.activeDays} of {daysBetween(me.range.from, me.range.to) + 1} days"
          />
          <StatCard label="Completions" value={me.totalCompletions} />
          <StatCard label="Active days" value={me.activeDays} hint={formatPercent(me.consistency)} />
        </div>
        <TrendChart title="Your completions" series={me.series} />
        <TypeBreakdown byType={me.byType} />
      {:else if insights.loading}
        <Skeleton height="24rem" label="Loading…" />
      {/if}
    </section>
  {/if}

  {#if showTeams}
    <section class="section" aria-labelledby="team-title">
      <div class="page-header">
        <h2 id="team-title">Team results</h2>
        {#if teamOptions.length > 1}
          <div class="field">
            <label for="a-team">Team</label>
            <select id="a-team" class="input" bind:value={selectedTeam} onchange={refresh}>
              {#each teamOptions as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
            </select>
          </div>
        {/if}
      </div>
      {#if teamOptions.length === 0}
        <div class="card"><p class="muted">You do not manage a team yet.</p></div>
      {:else if insights.team}
        <TeamSummaryPanel summary={insights.team} {teamName} />
      {:else if insights.loading}
        <Skeleton height="16rem" label="Loading…" />
      {/if}
    </section>
  {/if}

  <section class="card section" aria-labelledby="ch-title">
    <h2 id="ch-title">Challenge participation</h2>
    <FilterBar showActivityType={false} showStatus bind:status={challengeStatus} onchange={loadChallenges} />
    {#if challengeError}
      <p class="alert alert-error" role="alert">{challengeError}</p>
    {:else if challengeList.length === 0}
      <p class="muted">No challenges match this status.</p>
    {:else}
      <table class="data">
        <caption class="sr-only">Challenges and how many people take part</caption>
        <thead>
          <tr
            ><th scope="col">Challenge</th><th scope="col">Status</th><th scope="col">Dates</th><th
              scope="col">Participants</th
            ></tr
          >
        </thead>
        <tbody>
          {#each challengeList as c (c.id)}
            <tr>
              <td><a href="/challenge/{c.id}">{c.title}</a></td>
              <td>{c.status}</td>
              <td>{formatRange(c.startDate, c.endDate)}</td>
              <td>{pluralize(c.participantCount, 'person', 'people')}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  </section>
</div>

<style>
  .filters,
  .section {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
    gap: var(--space-3);
    align-items: center;
  }
</style>
