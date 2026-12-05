<script lang="ts">
  import { ApiError } from '$lib/services/apiClient';
  import { ACTIVITY_TYPES, type ActivityType } from '$lib/types/common';
  import type { Goal, NewGoal } from '$lib/types/habit';
  import { addDays, toDay } from '$lib/utils/date';
  import { ACTIVITY_LABEL } from '$lib/utils/formatters';
  import { validate, type FieldErrors } from '$lib/utils/forms';
  import { goalSchema } from '$lib/validation/habitSchema';

  interface Props {
    goal?: Goal;
    onsave: (value: NewGoal) => Promise<void>;
    oncancel: () => void;
  }
  let { goal, onsave, oncancel }: Props = $props();

  // svelte-ignore state_referenced_locally
  let title = $state(goal?.title ?? '');
  // svelte-ignore state_referenced_locally
  let activityType = $state<ActivityType | ''>(goal?.activityType ?? '');
  // null when the number input is empty
  // svelte-ignore state_referenced_locally
  let targetCount = $state<number | null>(goal?.targetCount ?? 5);
  // svelte-ignore state_referenced_locally
  let startDate = $state(goal?.startDate ?? toDay());
  // svelte-ignore state_referenced_locally
  let endDate = $state(goal?.endDate ?? addDays(toDay(), 6));

  let errors = $state<FieldErrors>({});
  let formError = $state<string | null>(null);
  let saving = $state(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    formError = null;
    const result = validate(goalSchema, {
      title,
      activityType: activityType || null,
      targetCount: targetCount ?? Number.NaN,
      startDate,
      endDate,
    });
    if (!result.ok) {
      errors = result.errors;
      return;
    }
    errors = {};
    saving = true;
    try {
      await onsave(result.data);
    } catch (err) {
      formError = err instanceof ApiError ? err.message : 'Could not save the goal. Please try again.';
    } finally {
      saving = false;
    }
  }
</script>

<form class="card form" onsubmit={submit} novalidate aria-label={goal ? 'Edit goal' : 'New goal'}>
  <h2>{goal ? 'Edit goal' : 'New goal'}</h2>
  {#if formError}<p class="alert alert-error" role="alert">{formError}</p>{/if}

  <div class="field">
    <label for="goal-title">Title</label>
    <input
      id="goal-title"
      class="input"
      bind:value={title}
      maxlength="120"
      aria-invalid={errors.title ? 'true' : undefined}
    />
    {#if errors.title}<p class="field-error">{errors.title}</p>{/if}
  </div>

  <div class="field">
    <label for="goal-type">Counts completions of</label>
    <select id="goal-type" class="input" bind:value={activityType}>
      <option value="">Any activity</option>
      {#each ACTIVITY_TYPES as t (t)}<option value={t}>{ACTIVITY_LABEL[t]}</option>{/each}
    </select>
  </div>

  <div class="field">
    <label for="goal-target">Target (number of completions)</label>
    <input
      id="goal-target"
      class="input"
      type="number"
      min="1"
      max="10000"
      step="1"
      bind:value={targetCount}
      aria-invalid={errors.targetCount ? 'true' : undefined}
    />
    {#if errors.targetCount}<p class="field-error">{errors.targetCount}</p>{/if}
  </div>

  <div class="dates">
    <div class="field">
      <label for="goal-start">Start date</label>
      <input
        id="goal-start"
        class="input"
        type="date"
        bind:value={startDate}
        aria-invalid={errors.startDate ? 'true' : undefined}
      />
      {#if errors.startDate}<p class="field-error">{errors.startDate}</p>{/if}
    </div>
    <div class="field">
      <label for="goal-end">End date</label>
      <input
        id="goal-end"
        class="input"
        type="date"
        bind:value={endDate}
        aria-invalid={errors.endDate ? 'true' : undefined}
      />
      {#if errors.endDate}<p class="field-error">{errors.endDate}</p>{/if}
    </div>
  </div>

  <div class="row">
    <button type="submit" class="btn" disabled={saving}>{saving ? 'Saving…' : 'Save goal'}</button>
    <button type="button" class="btn btn-secondary" onclick={oncancel}>Cancel</button>
  </div>
</form>

<style>
  .form {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    max-width: 36rem;
  }
  .dates {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
  }
  .row {
    display: flex;
    gap: var(--space-2);
  }
</style>
