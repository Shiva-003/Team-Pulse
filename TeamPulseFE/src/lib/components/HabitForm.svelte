<script lang="ts">
  import { ApiError } from '$lib/services/apiClient';
  import { ACTIVITY_TYPES, type ActivityType } from '$lib/types/common';
  import type { Habit, HabitScope } from '$lib/types/habit';
  import { ACTIVITY_LABEL } from '$lib/utils/formatters';
  import { validate, type FieldErrors } from '$lib/utils/forms';
  import { habitSchema } from '$lib/validation/habitSchema';

  export interface HabitFormValue {
    title: string;
    description: string;
    activityType: ActivityType;
    scope: HabitScope;
    teamId?: string;
    isActive: boolean;
  }

  interface Props {
    /** Set when editing; scope and team cannot change. */
    habit?: Habit;
    teams: Array<{ id: string; name: string }>;
    onsave: (value: HabitFormValue) => Promise<void>;
    oncancel: () => void;
  }
  let { habit, teams, onsave, oncancel }: Props = $props();

  const editing = $derived(!!habit);
  // svelte-ignore state_referenced_locally
  let title = $state(habit?.title ?? '');
  // svelte-ignore state_referenced_locally
  let description = $state(habit?.description ?? '');
  // svelte-ignore state_referenced_locally
  let activityType = $state<ActivityType | ''>(habit?.activityType ?? '');
  // svelte-ignore state_referenced_locally
  let scope = $state<HabitScope>(habit?.scope ?? 'private');
  // svelte-ignore state_referenced_locally
  let teamId = $state(habit?.teamId ?? teams[0]?.id ?? '');
  // svelte-ignore state_referenced_locally
  let isActive = $state(habit?.isActive ?? true);

  let errors = $state<FieldErrors>({});
  let formError = $state<string | null>(null);
  let saving = $state(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    formError = null;
    const result = validate(habitSchema, {
      title,
      description,
      activityType: activityType || undefined,
      scope,
      teamId: scope === 'team' ? teamId || undefined : undefined,
    });
    if (!result.ok) {
      errors = result.errors;
      return;
    }
    errors = {};
    saving = true;
    try {
      await onsave({ ...result.data, isActive });
    } catch (err) {
      formError = err instanceof ApiError ? err.message : 'Could not save the habit. Please try again.';
    } finally {
      saving = false;
    }
  }
</script>

<form class="card form" onsubmit={submit} novalidate aria-label={editing ? 'Edit habit' : 'New habit'}>
  <h2>{editing ? 'Edit habit' : 'New habit'}</h2>
  {#if formError}<p class="alert alert-error" role="alert">{formError}</p>{/if}

  <div class="field">
    <label for="habit-title">Title</label>
    <input
      id="habit-title"
      class="input"
      bind:value={title}
      maxlength="120"
      aria-invalid={errors.title ? 'true' : undefined}
      aria-describedby={errors.title ? 'habit-title-err' : undefined}
    />
    {#if errors.title}<p id="habit-title-err" class="field-error">{errors.title}</p>{/if}
  </div>

  <div class="field">
    <label for="habit-desc">Description (optional)</label>
    <textarea id="habit-desc" class="input" rows="2" bind:value={description} maxlength="1000"></textarea>
    {#if errors.description}<p class="field-error">{errors.description}</p>{/if}
  </div>

  <div class="field">
    <label for="habit-type">Activity type</label>
    <select
      id="habit-type"
      class="input"
      bind:value={activityType}
      aria-invalid={errors.activityType ? 'true' : undefined}
    >
      <option value="" disabled>Choose…</option>
      {#each ACTIVITY_TYPES as t (t)}<option value={t}>{ACTIVITY_LABEL[t]}</option>{/each}
    </select>
    {#if errors.activityType}<p class="field-error">{errors.activityType}</p>{/if}
  </div>

  <fieldset class="field" disabled={editing}>
    <legend>Who can see it</legend>
    <label class="radio"><input type="radio" bind:group={scope} value="private" /> Only me (private)</label>
    <label class="radio">
      <input type="radio" bind:group={scope} value="team" disabled={teams.length === 0} /> My team
      {#if teams.length === 0}<span class="hint">(you are not in a team)</span>{/if}
    </label>
    {#if editing}<p class="hint">Visibility cannot be changed after a habit is created.</p>{/if}
  </fieldset>

  {#if scope === 'team'}
    <div class="field">
      <label for="habit-team">Team</label>
      <select id="habit-team" class="input" bind:value={teamId} disabled={editing}>
        {#each teams as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
      </select>
      {#if errors.teamId}<p class="field-error">{errors.teamId}</p>{/if}
    </div>
  {/if}

  {#if editing}
    <label class="radio"><input type="checkbox" bind:checked={isActive} /> Active (uncheck to pause)</label>
  {/if}

  <div class="row">
    <button type="submit" class="btn" disabled={saving}>{saving ? 'Saving…' : 'Save habit'}</button>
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
  fieldset {
    border: 0;
    margin: 0;
    padding: 0;
  }
  legend {
    padding: 0;
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
  }
  .radio {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-weight: var(--weight-normal);
  }
  .row {
    display: flex;
    gap: var(--space-2);
  }
</style>
