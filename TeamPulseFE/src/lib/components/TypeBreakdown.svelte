<script lang="ts">
  import type { ByType } from '$lib/types/analytics';
  import type { ActivityType } from '$lib/types/common';
  import { ACTIVITY_LABEL, formatNumber } from '$lib/utils/formatters';

  interface Props {
    byType: ByType;
    title?: string;
  }
  let { byType, title = 'By activity type' }: Props = $props();

  const rows = $derived(
    (Object.entries(byType) as Array<[ActivityType, number]>)
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1]),
  );
  const max = $derived(Math.max(1, ...rows.map(([, n]) => n)));
</script>

<section class="breakdown" aria-label={title}>
  <h3>{title}</h3>
  {#if rows.length === 0}
    <p class="muted">No activity in this period.</p>
  {:else}
    <ul>
      {#each rows as [type, n] (type)}
        <li>
          <span class="name">{ACTIVITY_LABEL[type]}</span>
          <span class="track" aria-hidden="true"
            ><span class="fill" style:width="{(n / max) * 100}%"></span></span
          >
          <span class="count">{formatNumber(n)}</span>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  h3 {
    margin-bottom: var(--space-2);
    font-size: var(--text-base);
  }
  ul {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    grid-template-columns: 7rem 1fr 3rem;
    align-items: center;
    gap: var(--space-2);
  }
  .track {
    height: 8px;
    background: var(--color-surface-muted);
    border-radius: 4px;
    overflow: hidden;
  }
  .fill {
    display: block;
    height: 100%;
    background: var(--color-primary);
    border-radius: 4px;
  }
  .count {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
</style>
