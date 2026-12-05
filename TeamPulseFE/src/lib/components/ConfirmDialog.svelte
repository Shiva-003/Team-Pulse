<script lang="ts">
  import { ui } from '$lib/store/ui.svelte';

  let cancelButton = $state<HTMLButtonElement>();

  // focus the cancel button on open, give focus back on close
  $effect(() => {
    if (!ui.pendingConfirm) return;
    const opener = document.activeElement as HTMLElement | null;
    cancelButton?.focus();
    return () => opener?.focus?.();
  });

  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') ui.answerConfirm(false);
  }
</script>

{#if ui.pendingConfirm}
  {@const c = ui.pendingConfirm}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="backdrop" {onkeydown}>
    <div
      class="dialog card"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-msg"
    >
      <h2 id="confirm-title">{c.title}</h2>
      <p id="confirm-msg">{c.message}</p>
      <div class="row">
        <button
          type="button"
          class="btn btn-secondary"
          bind:this={cancelButton}
          onclick={() => ui.answerConfirm(false)}
        >
          Cancel
        </button>
        <button type="button" class="btn" class:btn-danger={c.danger} onclick={() => ui.answerConfirm(true)}>
          {c.confirmLabel}
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
    display: grid;
    place-items: center;
    padding: var(--space-4);
    background: rgb(0 0 0 / 0.45);
  }
  .dialog {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    width: 100%;
    max-width: 26rem;
    box-shadow: var(--shadow-md);
  }
  .row {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
  }
</style>
