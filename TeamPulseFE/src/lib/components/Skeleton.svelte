<script lang="ts">
  // A grey placeholder that holds the space while data loads, so the page does not jump when it arrives.
  let { height = '8rem', label = 'Loading…' }: { height?: string; label?: string } = $props();
</script>

<div class="skeleton" style:min-height={height} role="status">
  <span class="sr-only">{label}</span>
</div>

<style>
  .skeleton {
    background: var(--color-surface-muted);
    border-radius: var(--radius-md, 8px);
    animation: pulse 1.4s ease-in-out infinite;
  }
  @keyframes pulse {
    50% {
      opacity: 0.55;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .skeleton {
      animation: none;
    }
  }
</style>
