<script lang="ts">
  import type { TeamSummary } from '$lib/types/analytics';
  import { formatRange } from '$lib/utils/date';
  import { formatNumber } from '$lib/utils/formatters';
  import StatCard from './StatCard.svelte';
  import TrendChart from './TrendChart.svelte';
  import TypeBreakdown from './TypeBreakdown.svelte';

  interface Props {
    summary: TeamSummary;
    /** Falls back to the name on the summary. */
    teamName?: string;
  }
  let { summary, teamName }: Props = $props();

  const name = $derived(teamName ?? summary.teamName ?? 'Team');
</script>

<section class="card panel" aria-label="{name} summary">
  <header>
    <h2>{name}</h2>
    <span class="muted">{formatRange(summary.range.from, summary.range.to)}</span>
  </header>

  {#if summary.suppressed}
    <p class="alert alert-info" role="note">
      {#if summary.minGroupSize <= 1}
        No activity has been logged for this team in this period yet.
      {:else}
        Team results are hidden until at least {summary.minGroupSize} people have logged activity in this period.
        This protects individual privacy: with fewer people, one person's habits could be worked out from the totals.
      {/if}
    </p>
  {:else}
    <div class="stats">
      <StatCard label="People contributing" value={summary.contributors} />
      <StatCard label="Total completions" value={summary.totalCompletions} />
      <StatCard label="Average per person" value={formatNumber(summary.averageCompletionsPerContributor)} />
    </div>
    <TrendChart title="Team completions" series={summary.series} />
    <TypeBreakdown byType={summary.byType} />
  {/if}
</section>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
  }
  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
    gap: var(--space-3);
  }
</style>
