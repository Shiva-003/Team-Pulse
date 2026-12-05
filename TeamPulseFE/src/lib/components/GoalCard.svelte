<script lang="ts">
  import type { Goal } from '$lib/types/habit';
  import { goalProgress, type GoalState } from '$lib/utils/habits';
  import { formatRange, toDay } from '$lib/utils/date';
  import { activityLabel, pluralize } from '$lib/utils/formatters';
  import ProgressRing from './ProgressRing.svelte';

  interface Props {
    goal: Goal;
    /** Completions inside the goal's dates (and activity type). */
    completed: number;
    onedit?: (goal: Goal) => void;
    ondelete?: (goal: Goal) => void;
  }
  let { goal, completed, onedit, ondelete }: Props = $props();

  const progress = $derived(goalProgress(goal, completed, toDay()));
  const STATE: Record<GoalState, { label: string; cls: string }> = {
    upcoming: { label: 'Starts soon', cls: 'chip-info' },
    active: { label: 'In progress', cls: 'chip-success' },
    achieved: { label: 'Achieved', cls: 'chip-success' },
    missed: { label: 'Ended', cls: 'chip-warning' },
  };
  const state = $derived(STATE[progress.state]);
</script>

<article class="card goal">
  <ProgressRing value={progress.ratio} label={goal.title} size={88} />
  <div class="info">
    <header>
      <h3>{goal.title}</h3>
      <span class="chip {state.cls}">{state.label}</span>
    </header>
    <p>
      <strong>{completed}</strong> of {goal.targetCount}
      {#if progress.state === 'active'}
        <span class="muted">· {pluralize(progress.daysLeft, 'day')} left</span>
      {/if}
    </p>
    <p class="muted hint">
      {activityLabel(goal.activityType)} · {formatRange(goal.startDate, goal.endDate)}
    </p>
    <div class="actions">
      <button
        type="button"
        class="btn btn-secondary btn-small"
        aria-label="Edit goal {goal.title}"
        onclick={() => onedit?.(goal)}>Edit</button
      >
      <button
        type="button"
        class="btn btn-secondary btn-small"
        aria-label="Delete goal {goal.title}"
        onclick={() => ondelete?.(goal)}>Delete</button
      >
    </div>
  </div>
</article>

<style>
  .goal {
    display: flex;
    gap: var(--space-4);
    align-items: center;
  }
  .info {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--space-1);
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  h3 {
    font-size: var(--text-base);
  }
  .actions {
    display: flex;
    gap: var(--space-2);
    margin-top: var(--space-2);
  }
</style>
