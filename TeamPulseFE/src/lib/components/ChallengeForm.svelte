<script lang="ts">
  import { ApiError } from '$lib/services/apiClient';
  import type { BadgeMetric, NewChallenge } from '$lib/types/challenge';
  import { ACTIVITY_TYPES, type ActivityType } from '$lib/types/common';
  import { addDays, toDay } from '$lib/utils/date';
  import { ACTIVITY_LABEL } from '$lib/utils/formatters';
  import { validate, type FieldErrors } from '$lib/utils/forms';
  import { challengeSchema } from '$lib/validation/challengeSchema';

  interface Props {
    /** Teams the creator may run a challenge for. */
    teams: Array<{ id: string; name: string }>;
    /** Admins can also run company-wide challenges. */
    allowCompanyWide: boolean;
    onsave: (value: NewChallenge) => Promise<void>;
    oncancel: () => void;
  }
  let { teams, allowCompanyWide, onsave, oncancel }: Props = $props();

  interface RuleRow {
    key: number;
    name: string;
    metric: BadgeMetric;
    threshold: number | null;
  }

  let title = $state('');
  let description = $state('');
  let activityType = $state<ActivityType | ''>('');
  let startDate = $state(toDay());
  let endDate = $state(addDays(toDay(), 13));
  // svelte-ignore state_referenced_locally
  let teamId = $state(allowCompanyWide ? '' : (teams[0]?.id ?? ''));
  let rules = $state<RuleRow[]>([]);
  let nextKey = 1;

  let errors = $state<FieldErrors>({});
  let formError = $state<string | null>(null);
  let saving = $state(false);

  const addRule = () => rules.push({ key: nextKey++, name: '', metric: 'completions', threshold: 5 });
  const removeRule = (key: number) => (rules = rules.filter((r) => r.key !== key));

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    formError = null;
    if (!allowCompanyWide && !teamId) {
      errors = { teamId: 'Choose the team this challenge is for' };
      return;
    }
    const result = validate(challengeSchema, {
      title,
      description,
      activityType: activityType || null,
      startDate,
      endDate,
      teamId: teamId || null,
      badgeRules: rules.map((r) => ({
        name: r.name,
        metric: r.metric,
        threshold: r.threshold ?? Number.NaN,
      })),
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
      formError = err instanceof ApiError ? err.message : 'Could not create the challenge. Please try again.';
    } finally {
      saving = false;
    }
  }
</script>

<form class="card form" onsubmit={submit} novalidate aria-label="New challenge">
  <h2>New challenge</h2>
  {#if formError}<p class="alert alert-error" role="alert">{formError}</p>{/if}

  <div class="field">
    <label for="ch-title">Title</label>
    <input
      id="ch-title"
      class="input"
      bind:value={title}
      maxlength="120"
      aria-invalid={errors.title ? 'true' : undefined}
    />
    {#if errors.title}<p class="field-error">{errors.title}</p>{/if}
  </div>

  <div class="field">
    <label for="ch-desc">Description (optional)</label>
    <textarea id="ch-desc" class="input" rows="2" bind:value={description} maxlength="2000"></textarea>
  </div>

  <div class="field">
    <label for="ch-type">Counts completions of</label>
    <select id="ch-type" class="input" bind:value={activityType}>
      <option value="">Any activity</option>
      {#each ACTIVITY_TYPES as t (t)}<option value={t}>{ACTIVITY_LABEL[t]}</option>{/each}
    </select>
  </div>

  <div class="field">
    <label for="ch-team">Who can take part</label>
    <select id="ch-team" class="input" bind:value={teamId} aria-invalid={errors.teamId ? 'true' : undefined}>
      {#if allowCompanyWide}<option value="">Everyone in the company</option>{/if}
      {#each teams as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
    </select>
    {#if errors.teamId}<p class="field-error">{errors.teamId}</p>{/if}
  </div>

  <div class="dates">
    <div class="field">
      <label for="ch-start">Start date</label>
      <input
        id="ch-start"
        class="input"
        type="date"
        bind:value={startDate}
        aria-invalid={errors.startDate ? 'true' : undefined}
      />
      {#if errors.startDate}<p class="field-error">{errors.startDate}</p>{/if}
    </div>
    <div class="field">
      <label for="ch-end">End date</label>
      <input
        id="ch-end"
        class="input"
        type="date"
        bind:value={endDate}
        aria-invalid={errors.endDate ? 'true' : undefined}
      />
      {#if errors.endDate}<p class="field-error">{errors.endDate}</p>{/if}
    </div>
  </div>

  <fieldset class="badges">
    <legend>Badges (optional)</legend>
    <p class="hint">Badges are earned automatically when a participant reaches the threshold.</p>
    {#each rules as r, i (r.key)}
      <div class="rule">
        <div class="field">
          <label for="rule-name-{r.key}">Badge {i + 1} name</label>
          <input id="rule-name-{r.key}" class="input" bind:value={r.name} maxlength="60" />
        </div>
        <div class="field">
          <label for="rule-metric-{r.key}">Earned by</label>
          <select id="rule-metric-{r.key}" class="input" bind:value={r.metric}>
            <option value="completions">Total completions</option>
            <option value="streak">Streak (days in a row)</option>
          </select>
        </div>
        <div class="field">
          <label for="rule-threshold-{r.key}">Reach</label>
          <input
            id="rule-threshold-{r.key}"
            class="input"
            type="number"
            min="1"
            max="10000"
            bind:value={r.threshold}
          />
        </div>
        <button
          type="button"
          class="btn btn-secondary btn-small"
          aria-label="Remove badge {i + 1}"
          onclick={() => removeRule(r.key)}
        >
          Remove
        </button>
      </div>
    {/each}
    {#if errors.badgeRules}<p class="field-error">{errors.badgeRules}</p>{/if}
    {#each Object.entries(errors).filter(([k]) => k.startsWith('badgeRules.')) as [k, msg] (k)}
      <p class="field-error">{msg}</p>
    {/each}
    {#if rules.length < 10}
      <button type="button" class="btn btn-secondary btn-small" onclick={addRule}>Add a badge</button>
    {/if}
  </fieldset>

  <div class="row">
    <button type="submit" class="btn" disabled={saving}>{saving ? 'Creating…' : 'Create challenge'}</button>
    <button type="button" class="btn btn-secondary" onclick={oncancel}>Cancel</button>
  </div>
</form>

<style>
  .form {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    max-width: 40rem;
  }
  .dates {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
  }
  fieldset {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin: 0;
    padding: var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
  }
  legend {
    padding: 0 var(--space-1);
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
  }
  .rule {
    display: grid;
    grid-template-columns: 2fr 2fr 1fr auto;
    align-items: end;
    gap: var(--space-2);
  }
  .row {
    display: flex;
    gap: var(--space-2);
  }
  @media (max-width: 40rem) {
    .rule {
      grid-template-columns: 1fr;
    }
  }
</style>
