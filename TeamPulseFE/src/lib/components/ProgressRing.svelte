<script lang="ts">
  import { formatPercent } from '$lib/utils/formatters';

  interface Props {
    /** Progress from 0 to 1 (values outside are clamped). */
    value: number;
    label: string;
    caption?: string;
    size?: number;
  }
  let { value, label, caption, size = 96 }: Props = $props();

  const STROKE = 10;
  const clamped = $derived(Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);
  const radius = $derived((size - STROKE) / 2);
  const circumference = $derived(2 * Math.PI * radius);
  const offset = $derived(circumference * (1 - clamped));
</script>

<figure class="ring" style:width="{size}px">
  <svg
    width={size}
    height={size}
    viewBox="0 0 {size} {size}"
    role="img"
    aria-label="{label}: {formatPercent(clamped)}"
  >
    <circle class="track" cx={size / 2} cy={size / 2} r={radius} stroke-width={STROKE} fill="none" />
    <circle
      class="bar"
      cx={size / 2}
      cy={size / 2}
      r={radius}
      stroke-width={STROKE}
      fill="none"
      stroke-linecap="round"
      stroke-dasharray={circumference}
      stroke-dashoffset={offset}
      transform="rotate(-90 {size / 2} {size / 2})"
    />
    <text x="50%" y="50%" text-anchor="middle" dominant-baseline="central" class="pct"
      >{formatPercent(clamped)}</text
    >
  </svg>
  <figcaption>
    <span class="label">{label}</span>
    {#if caption}<span class="muted caption">{caption}</span>{/if}
  </figcaption>
</figure>

<style>
  .ring {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    text-align: center;
  }
  .track {
    stroke: var(--color-surface-muted);
  }
  .bar {
    stroke: var(--color-primary);
    transition: stroke-dashoffset 0.4s ease;
  }
  .pct {
    font-size: var(--text-lg);
    font-weight: var(--weight-bold);
    fill: var(--color-text);
  }
  .label {
    display: block;
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
  }
  .caption {
    display: block;
    font-size: var(--text-xs);
  }
</style>
