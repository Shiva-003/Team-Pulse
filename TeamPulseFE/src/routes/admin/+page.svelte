<script lang="ts">
  import AdminTeams from '$lib/components/AdminTeams.svelte';
  import AdminUsers from '$lib/components/AdminUsers.svelte';

  import { auth } from '$lib/store/auth.svelte';

  type Tab = 'users' | 'teams';
  const isAdmin = $derived(auth.user?.role === 'admin');
  let tab = $state<Tab>('users');
</script>

<svelte:head><title>Admin · TeamPulse</title></svelte:head>

<div class="page">
  {#if !isAdmin}
    <div class="page-header"><h1>My team</h1></div>
    <AdminTeams limited />
  {:else}
    <div class="page-header"><h1>Admin</h1></div>

    <div class="tabs">
      <div class="tabs" role="tablist" aria-label="Admin sections">
        <button
          type="button"
          role="tab"
          id="tab-users"
          aria-selected={tab === 'users'}
          aria-controls="panel-users"
          class="btn btn-small"
          class:btn-secondary={tab !== 'users'}
          onclick={() => (tab = 'users')}>Users</button
        >
        <button
          type="button"
          role="tab"
          id="tab-teams"
          aria-selected={tab === 'teams'}
          aria-controls="panel-teams"
          class="btn btn-small"
          class:btn-secondary={tab !== 'teams'}
          onclick={() => (tab = 'teams')}>Teams</button
        >
      </div>
      <!-- a link is not a tab, so it stays outside the tablist -->
      <a class="btn btn-secondary btn-small" href="/challenges">Challenges</a>
    </div>

    <div id="panel-users" role="tabpanel" aria-labelledby="tab-users" hidden={tab !== 'users'}>
      {#if tab === 'users'}<AdminUsers />{/if}
    </div>
    <div id="panel-teams" role="tabpanel" aria-labelledby="tab-teams" hidden={tab !== 'teams'}>
      {#if tab === 'teams'}<AdminTeams />{/if}
    </div>
  {/if}
</div>

<style>
  .tabs {
    display: flex;
    gap: var(--space-2);
  }
</style>
