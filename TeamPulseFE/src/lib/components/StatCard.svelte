<script lang="ts">
  import { formatNumber } from '$lib/utils/formatters';

  interface Props {
    label: string;
    value: number | string;
    hint?: string;
  }
  let { label, value, hint }: Props = $props();

  const shown = $derived(typeof value === 'number' ? formatNumber(value) : value);
</script>

<div class="card stat">
  <p class="label muted">{label}</p>
  <p class="value">{shown}</p>
  {#if hint}<p class="hint">{hint}</p>{/if}
</div>

<style>
  .stat {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  .label {
    font-size: var(--text-sm);
  }
  .value {
    font-size: var(--text-2xl);
    font-weight: var(--weight-bold);
    line-height: 1.1;
  }
</style>
