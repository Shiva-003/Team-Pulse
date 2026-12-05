<script lang="ts">
  import type { User } from '$lib/types/user';
  import { ROLE_LABEL } from '$lib/utils/role';

  interface Props {
    user: User;
    unread?: number;
    menuOpen?: boolean;
    onmenu?: () => void;
    onlogout?: () => void;
  }
  let { user, unread = 0, menuOpen = false, onmenu, onlogout }: Props = $props();

  const bellLabel = $derived(unread > 0 ? `Notifications, ${unread} unread` : 'Notifications');
</script>

<header class="navbar">
  <button
    type="button"
    class="btn btn-secondary btn-small menu"
    aria-label="Toggle navigation menu"
    aria-expanded={menuOpen}
    aria-controls="app-sidebar"
    onclick={() => onmenu?.()}
  >
    ☰
  </button>
  <a class="brand" href="/dashboard">TeamPulse</a>

  <div class="spacer"></div>

  <a class="bell" href="/notifications" aria-label={bellLabel}>
    <span aria-hidden="true">🔔</span>
    {#if unread > 0}
      <span class="badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>
    {/if}
  </a>

  <div class="who">
    <span class="name">{user.fullName}</span>
    <span class="chip">{ROLE_LABEL[user.role]}</span>
  </div>
  <button type="button" class="btn btn-secondary btn-small" onclick={() => onlogout?.()}>Sign out</button>
</header>

<style>
  .navbar {
    position: sticky;
    top: 0;
    z-index: 10;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    height: var(--navbar-height);
    padding: 0 var(--space-4);
    background: var(--color-surface);
    border-bottom: 1px solid var(--color-border);
  }
  .brand {
    font-weight: var(--weight-bold);
    font-size: var(--text-lg);
    color: var(--color-primary);
    text-decoration: none;
  }
  .spacer {
    flex: 1;
  }
  .bell {
    position: relative;
    display: inline-flex;
    padding: var(--space-2);
    text-decoration: none;
  }
  .badge {
    position: absolute;
    top: 0;
    right: 0;
    min-width: 1.25rem;
    padding: 0 var(--space-1);
    font-size: var(--text-xs);
    font-weight: var(--weight-bold);
    line-height: 1.25rem;
    text-align: center;
    color: #fff;
    background: var(--color-danger);
    border-radius: 999px;
  }
  .who {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .name {
    font-weight: var(--weight-medium);
  }
  .menu {
    display: none;
  }
  @media (max-width: 48rem) {
    .menu {
      display: inline-flex;
    }
    .name {
      display: none;
    }
  }
</style>
