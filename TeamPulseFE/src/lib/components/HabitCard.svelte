<script lang="ts">
  import type { Habit, Streak } from '$lib/types/habit';
  import { toDay } from '$lib/utils/date';
  import { activityLabel, pluralize } from '$lib/utils/formatters';

  interface Props {
    habit: Habit;
    streak?: Streak | null;
    /** Disables the button while a completion is being saved. */
    busy?: boolean;
    /** Hide the action for habits the viewer only watches. */
    canComplete?: boolean;
    /** Show edit and delete (owner, or admin for team habits). */
    canEdit?: boolean;
    oncomplete?: (habit: Habit) => void;
    onedit?: (habit: Habit) => void;
    ondelete?: (habit: Habit) => void;
  }
  let {
    habit,
    streak = null,
    busy = false,
    canComplete = true,
    canEdit = false,
    oncomplete,
    onedit,
    ondelete,
  }: Props = $props();

  const doneToday = $derived(streak?.lastCompletedOn === toDay());

  function completeLabel() {
    if (busy) return 'Saving…';
    if (doneToday) return 'Done today ✓';
    return 'Mark done today';
  }
</script>

<article class="card habit" class:inactive={!habit.isActive}>
  <header>
    <h3>{habit.title}</h3>
    <div class="chips">
      <span class="chip">{activityLabel(habit.activityType)}</span>
      <span class="chip" class:chip-info={habit.scope === 'team'}
        >{habit.scope === 'team' ? 'Team' : 'Private'}</span
      >
      {#if !habit.isActive}<span class="chip chip-warning">Paused</span>{/if}
    </div>
  </header>

  {#if habit.description}<p class="muted">{habit.description}</p>{/if}

  <p class="streak" aria-label="Streak">
    {#if streak && streak.current > 0}
      <strong>{pluralize(streak.current, 'day')}</strong> in a row
      <span class="muted">· best {streak.longest}</span>
    {:else if streak && streak.longest > 0}
      <span class="muted">Streak ended · best {pluralize(streak.longest, 'day')}</span>
    {:else}
      <span class="muted">No streak yet</span>
    {/if}
  </p>

  <div class="actions">
    {#if canComplete && habit.isActive}
      <button
        type="button"
        class="btn btn-small"
        disabled={busy || doneToday}
        onclick={() => oncomplete?.(habit)}
      >
        {completeLabel()}
      </button>
    {/if}
    {#if canEdit}
      <button
        type="button"
        class="btn btn-secondary btn-small"
        aria-label="Edit {habit.title}"
        onclick={() => onedit?.(habit)}>Edit</button
      >
      <button
        type="button"
        class="btn btn-secondary btn-small"
        aria-label="Delete {habit.title}"
        onclick={() => ondelete?.(habit)}>Delete</button
      >
    {/if}
  </div>
</article>

<style>
  .habit {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-3);
  }
  .inactive {
    opacity: 0.75;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    width: 100%;
  }
  h3 {
    font-size: var(--text-base);
  }
  .chips {
    display: flex;
    gap: var(--space-1);
  }
</style>
