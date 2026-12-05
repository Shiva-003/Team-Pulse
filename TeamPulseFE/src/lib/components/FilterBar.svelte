<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { ChallengeStatus } from '$lib/types/challenge';
  import { ACTIVITY_TYPES, type ActivityType } from '$lib/types/common';
  import { ACTIVITY_LABEL } from '$lib/utils/formatters';

  interface Props {
    search?: string;
    activityType?: ActivityType | '';
    status?: ChallengeStatus | '';
    from?: string;
    to?: string;
    showSearch?: boolean;
    showActivityType?: boolean;
    showStatus?: boolean;
    showDates?: boolean;
    onchange?: () => void;
    /** Extra controls shown after the standard ones. */
    extra?: Snippet;
  }
  let {
    search = $bindable(''),
    activityType = $bindable(''),
    status = $bindable(''),
    from = $bindable(''),
    to = $bindable(''),
    showSearch = false,
    showActivityType = true,
    showStatus = false,
    showDates = false,
    onchange,
    extra,
  }: Props = $props();

  const hasFilters = $derived(!!(search || activityType || status || from || to));
  function clear() {
    search = '';
    activityType = '';
    status = '';
    from = '';
    to = '';
    onchange?.();
  }
</script>

<form class="filters" role="search" aria-label="Filters" onsubmit={(e) => e.preventDefault()}>
  {#if showSearch}
    <div class="field">
      <label for="f-search">Search</label>
      <input id="f-search" class="input" type="search" bind:value={search} oninput={() => onchange?.()} />
    </div>
  {/if}
  {#if showActivityType}
    <div class="field">
      <label for="f-type">Activity type</label>
      <select id="f-type" class="input" bind:value={activityType} onchange={() => onchange?.()}>
        <option value="">All</option>
        {#each ACTIVITY_TYPES as t (t)}<option value={t}>{ACTIVITY_LABEL[t]}</option>{/each}
      </select>
    </div>
  {/if}
  {#if showStatus}
    <div class="field">
      <label for="f-status">Status</label>
      <select id="f-status" class="input" bind:value={status} onchange={() => onchange?.()}>
        <option value="">All</option>
        <option value="upcoming">Upcoming</option>
        <option value="active">Active</option>
        <option value="completed">Completed</option>
      </select>
    </div>
  {/if}
  {#if showDates}
    <div class="field">
      <label for="f-from">From</label>
      <input id="f-from" class="input" type="date" bind:value={from} onchange={() => onchange?.()} />
    </div>
    <div class="field">
      <label for="f-to">To</label>
      <input id="f-to" class="input" type="date" bind:value={to} onchange={() => onchange?.()} />
    </div>
  {/if}
  {@render extra?.()}
  {#if hasFilters}
    <button type="button" class="btn btn-secondary btn-small clear" onclick={clear}>Clear filters</button>
  {/if}
</form>

<style>
  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-3);
  }
  .field {
    min-width: 9rem;
  }
  .clear {
    align-self: flex-end;
    margin-bottom: 2px;
  }
</style>
