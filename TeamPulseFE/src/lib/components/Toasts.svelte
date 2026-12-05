<script lang="ts">
  import { ui } from '$lib/store/ui.svelte';
</script>

<div class="toasts" role="region" aria-label="Notifications from the app" aria-live="polite">
  {#each ui.toasts as t (t.id)}
    <div class="toast {t.kind}" role={t.kind === 'error' ? 'alert' : 'status'}>
      <span>{t.message}</span>
      <button type="button" class="close" aria-label="Dismiss message" onclick={() => ui.dismissToast(t.id)}
        >✕</button
      >
    </div>
  {/each}
</div>

<style>
  .toasts {
    position: fixed;
    right: var(--space-4);
    bottom: var(--space-4);
    z-index: 50;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    max-width: min(24rem, calc(100vw - 2rem));
  }
  .toast {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-left-width: 4px;
    border-radius: var(--radius-sm);
    box-shadow: var(--shadow-md);
  }
  .success {
    border-left-color: var(--color-success);
  }
  .info {
    border-left-color: var(--color-info);
  }
  .warning {
    border-left-color: var(--color-warning);
  }
  .error {
    border-left-color: var(--color-danger);
  }
  .close {
    padding: 0 var(--space-1);
    font: inherit;
    color: var(--color-text-muted);
    background: none;
    border: 0;
    cursor: pointer;
  }
</style>
