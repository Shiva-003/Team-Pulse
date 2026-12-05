<script lang="ts">
  interface Props {
    page: number;
    pageSize: number;
    total: number;
    onpage: (page: number) => void;
  }
  let { page, pageSize, total, onpage }: Props = $props();

  const pages = $derived(Math.max(1, Math.ceil(total / pageSize)));
</script>

{#if total > pageSize}
  <nav class="pager" aria-label="Pagination">
    <button
      type="button"
      class="btn btn-secondary btn-small"
      disabled={page <= 1}
      onclick={() => onpage(page - 1)}
    >
      Previous
    </button>
    <span class="muted" aria-live="polite">Page {page} of {pages}</span>
    <button
      type="button"
      class="btn btn-secondary btn-small"
      disabled={page >= pages}
      onclick={() => onpage(page + 1)}
    >
      Next
    </button>
  </nav>
{/if}

<style>
  .pager {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-3);
  }
</style>
