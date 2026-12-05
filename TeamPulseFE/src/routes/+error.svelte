<script lang="ts">
  import { page } from '$app/state';
</script>

<svelte:head><title>Not found · TeamPulse</title></svelte:head>

<div class="wrap">
  <div class="card">
    <h1>{page.status === 404 ? 'Page not found' : 'Something went wrong'}</h1>
    <p class="muted">
      {page.status === 404 ? 'That page does not exist.' : (page.error?.message ?? 'Please try again.')}
    </p>
    <p><a class="btn" href="/dashboard">Back to the dashboard</a></p>
  </div>
</div>

<style>
  .wrap {
    display: grid;
    place-items: center;
    min-height: 60vh;
    padding: var(--space-4);
  }
  .card {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    max-width: 28rem;
  }
</style>
