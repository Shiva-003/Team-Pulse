<script lang="ts">
  import { goto } from '$app/navigation';
  import { untrack } from 'svelte';
  import LeaderboardTable from '$lib/components/LeaderboardTable.svelte';
  import { ApiError, toApiError } from '$lib/services/apiClient';
  import { challengeService } from '$lib/services/challengeService';
  import { auth } from '$lib/store/auth.svelte';
  import { ui } from '$lib/store/ui.svelte';
  import type { BadgeMetric, ChallengeDetail, Leaderboard, LeaderboardView } from '$lib/types/challenge';
  import { hasPersonalView } from '$lib/utils/role';
  import { formatRange } from '$lib/utils/date';
  import { activityLabel, pluralize } from '$lib/utils/formatters';
  import { validate, type FieldErrors } from '$lib/utils/forms';
  import { toast } from '$lib/utils/toast';
  import { badgeRuleSchema, challengeEditSchema } from '$lib/validation/challengeSchema';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  let detail = $state<ChallengeDetail | null>(null);
  let board = $state<Leaderboard | null>(null);
  let view = $state<LeaderboardView | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let boardError = $state<string | null>(null);
  let busy = $state(false);

  let editing = $state(false);
  let editTitle = $state('');
  let editDescription = $state('');
  let editEnd = $state('');
  let editErrors = $state<FieldErrors>({});
  let editFormError = $state<string | null>(null);

  let addingRule = $state(false);
  let ruleName = $state('');
  let ruleMetric = $state<BadgeMetric>('completions');
  let ruleThreshold = $state<number | null>(5);
  let ruleErrors = $state<FieldErrors>({});
  let ruleFormError = $state<string | null>(null);

  const user = $derived(auth.user!);
  const canTakePart = $derived(hasPersonalView(user));
  const joined = $derived(detail?.me != null);
  const earned = $derived(new Set(detail?.me?.badges ?? []));

  async function load(id: string) {
    loading = true;
    error = null;
    try {
      detail = await challengeService.get(id);
      await loadBoard(id, view ?? undefined);
    } catch (err) {
      error = toApiError(err).message;
    } finally {
      loading = false;
    }
  }

  async function loadBoard(id: string, requested?: LeaderboardView) {
    boardError = null;
    try {
      board = await challengeService.leaderboard(id, requested);
      view = board.view;
    } catch (err) {
      boardError = toApiError(err).message;
    }
  }

  // reload when switching to another challenge
  $effect(() => {
    const id = data.id;
    untrack(() => {
      view = null;
      void load(id);
    });
  });

  async function setView(next: LeaderboardView) {
    if (next === view) return;
    await loadBoard(data.id, next);
  }

  async function join() {
    busy = true;
    try {
      await challengeService.join(data.id);
      toast.success('You joined this challenge. Press "Mark today as done" each day to earn points.');
      view = null;
      await load(data.id);
    } catch (err) {
      toast.fromError(err);
    } finally {
      busy = false;
    }
  }

  async function checkIn() {
    busy = true;
    try {
      const result = await challengeService.checkIn(data.id);
      if (result.alreadyCheckedIn) toast.info('You already checked in today.');
      else if (result.newBadges.length > 0)
        toast.success(`Done for today! You earned: ${result.newBadges.join(', ')}.`);
      else toast.success(`Done for today! You now have ${pluralize(result.score, 'point')}.`);
      await load(data.id);
    } catch (err) {
      toast.fromError(err);
    } finally {
      busy = false;
    }
  }

  async function leave() {
    const ok = await ui.confirm({
      title: 'Leave challenge?',
      message: 'You will be removed from the standings and your score here is lost.',
      confirmLabel: 'Leave',
    });
    if (!ok) return;
    busy = true;
    try {
      await challengeService.leave(data.id);
      toast.success('You left the challenge.');
      view = null;
      await load(data.id);
    } catch (err) {
      toast.fromError(err);
    } finally {
      busy = false;
    }
  }

  function startEdit() {
    if (!detail) return;
    editTitle = detail.title;
    editDescription = detail.description;
    editEnd = detail.endDate;
    editErrors = {};
    editFormError = null;
    editing = true;
  }

  async function saveEdit(e: SubmitEvent) {
    e.preventDefault();
    const result = validate(challengeEditSchema, {
      title: editTitle,
      description: editDescription,
      endDate: editEnd,
    });
    if (!result.ok) {
      editErrors = result.errors;
      return;
    }
    editErrors = {};
    busy = true;
    try {
      await challengeService.update(data.id, result.data);
      toast.success('Challenge updated.');
      editing = false;
      await load(data.id);
    } catch (err) {
      editFormError = err instanceof ApiError ? err.message : 'Could not save the changes.';
    } finally {
      busy = false;
    }
  }

  async function remove() {
    const ok = await ui.confirm({
      title: 'Delete challenge?',
      message: 'The challenge, its standings and its badges will be permanently removed for everyone.',
      confirmLabel: 'Delete',
    });
    if (!ok) return;
    busy = true;
    try {
      await challengeService.remove(data.id);
      toast.success('Challenge deleted.');
      await goto('/challenges');
    } catch (err) {
      toast.fromError(err);
      busy = false;
    }
  }

  async function addRule(e: SubmitEvent) {
    e.preventDefault();
    const result = validate(badgeRuleSchema, {
      name: ruleName,
      metric: ruleMetric,
      threshold: ruleThreshold ?? Number.NaN,
    });
    if (!result.ok) {
      ruleErrors = result.errors;
      return;
    }
    ruleErrors = {};
    busy = true;
    try {
      await challengeService.addBadgeRule(data.id, result.data);
      toast.success('Badge added.');
      addingRule = false;
      ruleName = '';
      await load(data.id);
    } catch (err) {
      ruleFormError = err instanceof ApiError ? err.message : 'Could not add the badge.';
    } finally {
      busy = false;
    }
  }

  const STATUS = {
    upcoming: { label: 'Upcoming', cls: 'chip-info' },
    active: { label: 'Active', cls: 'chip-success' },
    completed: { label: 'Completed', cls: '' },
  } as const;
</script>

<svelte:head><title>{detail?.title ?? 'Challenge'} · TeamPulse</title></svelte:head>

<div class="page">
  <p><a href="/challenges">← All challenges</a></p>

  {#if loading && !detail}
    <p class="muted" role="status">Loading challenge…</p>
  {:else if error || !detail}
    <p class="alert alert-error" role="alert">{error ?? 'Challenge not found.'}</p>
  {:else}
    {@const status = STATUS[detail.status]}
    <section class="card head">
      <div class="page-header">
        <h1>{detail.title}</h1>
        <span class="chip {status.cls}">{status.label}</span>
      </div>
      {#if detail.description}<p>{detail.description}</p>{/if}
      <p class="muted">
        {formatRange(detail.startDate, detail.endDate)} · {activityLabel(detail.activityType)} ·
        {pluralize(detail.participantCount, 'participant')}
      </p>

      <div class="actions">
        {#if joined}
          <span class="chip chip-success">You are taking part · {detail.me?.score ?? 0} points</span>
          {#if detail.status === 'active'}
            {#if detail.me?.checkedInToday}
              <span class="chip chip-success">✓ Done for today</span>
            {:else}
              <button type="button" class="btn" disabled={busy} onclick={checkIn}>Mark today as done</button>
            {/if}
          {/if}
          {#if detail.status !== 'completed'}
            <button type="button" class="btn btn-secondary btn-small" disabled={busy} onclick={leave}
              >Leave</button
            >
          {/if}
        {:else if canTakePart && detail.status !== 'completed'}
          <button type="button" class="btn" disabled={busy} onclick={join}>Join this challenge</button>
        {/if}
        {#if detail.canManage && detail.status !== 'completed'}
          <button type="button" class="btn btn-secondary btn-small" disabled={busy} onclick={startEdit}
            >Edit</button
          >
        {/if}
        {#if detail.canManage}
          <button type="button" class="btn btn-secondary btn-small" disabled={busy} onclick={remove}
            >Delete</button
          >
        {/if}
      </div>
    </section>

    {#if editing}
      <form class="card form" onsubmit={saveEdit} novalidate aria-label="Edit challenge">
        <h2>Edit challenge</h2>
        <p class="hint">Rules and start date are fixed once a challenge exists.</p>
        {#if editFormError}<p class="alert alert-error" role="alert">{editFormError}</p>{/if}
        <div class="field">
          <label for="e-title">Title</label>
          <input
            id="e-title"
            class="input"
            bind:value={editTitle}
            aria-invalid={editErrors.title ? 'true' : undefined}
          />
          {#if editErrors.title}<p class="field-error">{editErrors.title}</p>{/if}
        </div>
        <div class="field">
          <label for="e-desc">Description</label>
          <textarea id="e-desc" class="input" rows="3" bind:value={editDescription}></textarea>
          {#if editErrors.description}<p class="field-error">{editErrors.description}</p>{/if}
        </div>
        <div class="field">
          <label for="e-end">End date</label>
          <input
            id="e-end"
            class="input"
            type="date"
            bind:value={editEnd}
            aria-invalid={editErrors.endDate ? 'true' : undefined}
          />
          {#if editErrors.endDate}<p class="field-error">{editErrors.endDate}</p>{/if}
        </div>
        <div class="actions">
          <button type="submit" class="btn" disabled={busy}>Save changes</button>
          <button type="button" class="btn btn-secondary" onclick={() => (editing = false)}>Cancel</button>
        </div>
      </form>
    {/if}

    {#if detail.status === 'completed'}
      <section class="card" aria-labelledby="winners-title">
        <h2 id="winners-title">Winners</h2>
        {#if detail.winners.length === 0}
          <p class="muted">Nobody scored in this challenge.</p>
        {:else}
          <ul>
            {#each detail.winners as w (w.name)}<li>
                🏆 <strong>{w.name}</strong> · {w.score} points
              </li>{/each}
          </ul>
        {/if}
      </section>
    {/if}

    <section class="card" aria-labelledby="board-title">
      <div class="page-header">
        <h2 id="board-title">Standings</h2>
        <div class="actions">
          {#if joined}
            <div class="toggle" role="group" aria-label="Standings view">
              <button
                type="button"
                class="btn btn-small"
                class:btn-secondary={view !== 'individual'}
                aria-pressed={view === 'individual'}
                onclick={() => setView('individual')}>Individuals</button
              >
              <button
                type="button"
                class="btn btn-small"
                class:btn-secondary={view !== 'team'}
                aria-pressed={view === 'team'}
                onclick={() => setView('team')}>Teams</button
              >
            </div>
          {/if}
          <button
            type="button"
            class="btn btn-secondary btn-small"
            onclick={() => loadBoard(data.id, view ?? undefined)}
          >
            Refresh
          </button>
        </div>
      </div>
      {#if !joined}
        <p class="hint">
          {canTakePart
            ? 'Join the challenge to see how you rank against your colleagues. Until then you see team standings.'
            : 'Individual scores are only visible to the people taking part, so you see team standings.'}
        </p>
      {/if}
      {#if boardError}
        <p class="alert alert-error" role="alert">{boardError}</p>
      {:else if board}
        <LeaderboardTable view={board.view} entries={board.entries} currentUserId={user.id} />
      {/if}
    </section>

    <section class="card" aria-labelledby="badges-title">
      <div class="page-header">
        <h2 id="badges-title">Badges</h2>
        {#if detail.canManage && detail.status !== 'completed' && !addingRule}
          <button type="button" class="btn btn-secondary btn-small" onclick={() => (addingRule = true)}
            >Add a badge</button
          >
        {/if}
      </div>

      {#if addingRule}
        <form class="rule" onsubmit={addRule} novalidate aria-label="Add badge">
          {#if ruleFormError}<p class="alert alert-error" role="alert">{ruleFormError}</p>{/if}
          <div class="field">
            <label for="r-name">Badge name</label>
            <input
              id="r-name"
              class="input"
              bind:value={ruleName}
              aria-invalid={ruleErrors.name ? 'true' : undefined}
            />
            {#if ruleErrors.name}<p class="field-error">{ruleErrors.name}</p>{/if}
          </div>
          <div class="field">
            <label for="r-metric">Earned by</label>
            <select id="r-metric" class="input" bind:value={ruleMetric}>
              <option value="completions">Total completions</option>
              <option value="streak">Streak (days in a row)</option>
            </select>
          </div>
          <div class="field">
            <label for="r-threshold">Reach</label>
            <input id="r-threshold" class="input" type="number" min="1" bind:value={ruleThreshold} />
            {#if ruleErrors.threshold}<p class="field-error">{ruleErrors.threshold}</p>{/if}
          </div>
          <div class="actions">
            <button type="submit" class="btn btn-small" disabled={busy}>Add badge</button>
            <button type="button" class="btn btn-secondary btn-small" onclick={() => (addingRule = false)}
              >Cancel</button
            >
          </div>
        </form>
      {/if}

      {#if detail.badgeRules.length === 0}
        <p class="muted">This challenge has no badges.</p>
      {:else}
        <ul class="badges">
          {#each detail.badgeRules as rule (rule.id)}
            <li class="badge" class:earned={earned.has(rule.name)}>
              <strong>{rule.name}</strong>
              <span class="muted">
                {rule.metric === 'completions'
                  ? `${pluralize(rule.threshold, 'completion')}`
                  : `${pluralize(rule.threshold, 'day')} streak`}
              </span>
              {#if earned.has(rule.name)}<span class="chip chip-success">Earned</span>{/if}
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}
</div>

<style>
  .head,
  .form {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .form {
    max-width: 36rem;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .toggle {
    display: flex;
    gap: var(--space-1);
  }
  .badges {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
    gap: var(--space-3);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .badge {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding: var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
  }
  .badge.earned {
    border-color: var(--color-success);
    background: var(--color-success-soft);
  }
  .rule {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    max-width: 24rem;
    margin-bottom: var(--space-3);
  }
</style>
