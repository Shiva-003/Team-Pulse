<script lang="ts">
  import { onMount } from 'svelte';
  import NotificationCard from '$lib/components/NotificationCard.svelte';
  import Pager from '$lib/components/Pager.svelte';
  import { notifications } from '$lib/store/notifications.svelte';
  import type { AppNotification } from '$lib/types/notification';
  import { toast } from '$lib/utils/toast';

  const PAGE_SIZE = 20;
  let unreadOnly = $state(false);
  let page = $state(1);

  const load = () => notifications.load({ unread: unreadOnly || undefined, page, pageSize: PAGE_SIZE });

  onMount(() => {
    void load();
  });

  async function markRead(n: AppNotification) {
    try {
      await notifications.markRead(n.id);
      if (unreadOnly) await load(); // no longer unread
    } catch (err) {
      toast.fromError(err);
    }
  }

  async function markAll() {
    try {
      await notifications.markAllRead();
      toast.success('All notifications marked as read.');
      if (unreadOnly) await load();
    } catch (err) {
      toast.fromError(err);
    }
  }
</script>

<svelte:head><title>Notifications · TeamPulse</title></svelte:head>

<div class="page">
  <div class="page-header">
    <h1>Notifications</h1>
    <div class="actions">
      <label class="check">
        <input
          type="checkbox"
          bind:checked={unreadOnly}
          onchange={() => {
            page = 1;
            void load();
          }}
        />
        Unread only
      </label>
      <button
        type="button"
        class="btn btn-secondary btn-small"
        disabled={notifications.unread === 0}
        onclick={markAll}
      >
        Mark all as read
      </button>
    </div>
  </div>

  {#if notifications.error}
    <p class="alert alert-error" role="alert">{notifications.error}</p>
  {:else if notifications.loading && notifications.items.length === 0}
    <p class="muted" role="status">Loading…</p>
  {:else if notifications.items.length === 0}
    <div class="card">
      <p>
        {unreadOnly
          ? 'You are all caught up.'
          : 'No notifications yet. Streak milestones, badges and new challenges show up here.'}
      </p>
    </div>
  {:else}
    <ul class="list">
      {#each notifications.items as n (n.id)}
        <li><NotificationCard notification={n} onread={markRead} /></li>
      {/each}
    </ul>
    <Pager
      {page}
      pageSize={PAGE_SIZE}
      total={notifications.total}
      onpage={(p) => {
        page = p;
        void load();
      }}
    />
  {/if}
</div>

<style>
  .actions {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }
  .check {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .list {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin: 0;
    padding: 0;
    list-style: none;
  }
</style>
