<script lang="ts">
  import type { SeriesPoint } from '$lib/types/analytics';
  import { formatDay } from '$lib/utils/date';
  import { formatNumber, pluralize } from '$lib/utils/formatters';

  interface Props {
    series: SeriesPoint[];
    title: string;
    height?: number;
  }
  let { series, title, height = 180 }: Props = $props();

  const W = 600;
  const PAD = { top: 12, right: 8, bottom: 24, left: 36 };

  // round the axis max up so gridlines land on clean numbers
  function niceMax(n: number): number {
    if (n <= 4) return 4;
    const pow = 10 ** Math.floor(Math.log10(n));
    return Math.ceil(n / pow) * pow;
  }

  const max = $derived(niceMax(Math.max(0, ...series.map((p) => p.completions))));
  const ticks = $derived([0, max / 2, max]);
  const innerW = W - PAD.left - PAD.right;
  const innerH = $derived(height - PAD.top - PAD.bottom);
  const slot = $derived(series.length ? innerW / series.length : innerW);
  const barW = $derived(Math.max(2, Math.min(28, slot * 0.6)));
  const y = (v: number) => PAD.top + innerH - (v / max) * innerH;

  let hovered = $state<number | null>(null);
  const label = (p: SeriesPoint) => (/^\d{4}-\d{2}-\d{2}$/.test(p.period) ? formatDay(p.period) : p.period);
  const total = $derived(series.reduce((n, p) => n + p.completions, 0));
</script>

<figure class="trend">
  <figcaption>{title}</figcaption>
  {#if series.length === 0}
    <p class="muted">No activity in this period.</p>
  {:else}
    <svg
      viewBox="0 0 {W} {height}"
      role="img"
      aria-label="{title}: {pluralize(total, 'completion')} across {pluralize(series.length, 'period')}"
      onmouseleave={() => (hovered = null)}
    >
      {#each ticks as t (t)}
        <line class="grid" x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
        <text class="tick" x={PAD.left - 6} y={y(t)} text-anchor="end" dominant-baseline="central"
          >{formatNumber(t)}</text
        >
      {/each}

      {#each series as p, i (p.period)}
        {@const x = PAD.left + slot * i + (slot - barW) / 2}
        {@const h = innerH - (y(p.completions) - PAD.top)}
        <!-- full-height hover target; the visible bar is thinner -->
        <rect
          class="hit"
          x={PAD.left + slot * i}
          y={PAD.top}
          width={slot}
          height={innerH}
          role="presentation"
          onmouseenter={() => (hovered = i)}
        />
        {#if p.completions > 0}
          <path
            class="bar"
            class:active={hovered === i}
            d="M{x},{PAD.top + innerH} v{-Math.max(0, h - 4)} a4,4 0 0 1 4,-4 h{barW -
              8} a4,4 0 0 1 4,4 v{Math.max(0, h - 4)} z"
          />
        {/if}
      {/each}

      {#if series.length > 0}
        <text class="tick" x={PAD.left} y={height - 6}>{label(series[0]!)}</text>
        {#if series.length > 1}
          <text class="tick" x={W - PAD.right} y={height - 6} text-anchor="end"
            >{label(series[series.length - 1]!)}</text
          >
        {/if}
      {/if}
    </svg>

    {#if hovered !== null && series[hovered]}
      <p class="tooltip" aria-hidden="true">
        {label(series[hovered]!)}: <strong>{pluralize(series[hovered]!.completions, 'completion')}</strong>
      </p>
    {/if}

    <!-- same numbers as a table for screen readers -->
    <table class="sr-only">
      <caption>{title}</caption>
      <thead><tr><th scope="col">Period</th><th scope="col">Completions</th></tr></thead>
      <tbody>
        {#each series as p (p.period)}
          <tr><td>{label(p)}</td><td>{p.completions}</td></tr>
        {/each}
      </tbody>
    </table>
  {/if}
</figure>

<style>
  .trend {
    margin: 0;
    position: relative;
  }
  figcaption {
    margin-bottom: var(--space-2);
    font-weight: var(--weight-medium);
  }
  svg {
    width: 100%;
    height: auto;
    display: block;
  }
  .grid {
    stroke: var(--color-border);
    stroke-width: 1;
  }
  .tick {
    font-size: 11px;
    fill: var(--color-text-muted);
  }
  .bar {
    fill: var(--color-primary);
    opacity: 0.85;
  }
  .bar.active {
    opacity: 1;
  }
  .hit {
    fill: transparent;
  }
  .tooltip {
    margin-top: var(--space-1);
    font-size: var(--text-sm);
    color: var(--color-text-muted);
  }
</style>
