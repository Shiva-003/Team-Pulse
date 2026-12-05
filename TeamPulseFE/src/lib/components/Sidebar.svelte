<script lang="ts">
  import type { User } from '$lib/types/user';
  import { navFor } from '$lib/utils/role';

  interface Props {
    user: User;
    currentPath: string;
    open?: boolean;
    onnavigate?: () => void;
  }
  let { user, currentPath, open = false, onnavigate }: Props = $props();

  const items = $derived(navFor(user));
  // /challenge/<id> counts as the Challenges entry
  const isCurrent = (href: string) =>
    currentPath === href ||
    currentPath.startsWith(`${href}/`) ||
    (href === '/challenges' && currentPath.startsWith('/challenge/'));
</script>

<nav id="app-sidebar" class="sidebar" class:open aria-label="Main">
  <ul>
    {#each items as item (item.href)}
      <li>
        <a
          href={item.href}
          class:current={isCurrent(item.href)}
          aria-current={isCurrent(item.href) ? 'page' : undefined}
          onclick={() => onnavigate?.()}
        >
          {item.label}
        </a>
      </li>
    {/each}
  </ul>
</nav>

<style>
  .sidebar {
    width: var(--sidebar-width);
    padding: var(--space-4) var(--space-3);
    background: var(--color-surface);
    border-right: 1px solid var(--color-border);
  }
  ul {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  a {
    display: block;
    padding: var(--space-2) var(--space-3);
    color: var(--color-text);
    text-decoration: none;
    border-radius: var(--radius-sm);
  }
  a:hover {
    background: var(--color-surface-muted);
  }
  a.current {
    font-weight: var(--weight-medium);
    color: var(--color-primary);
    background: var(--color-primary-soft);
  }
  @media (max-width: 48rem) {
    .sidebar {
      position: fixed;
      inset: var(--navbar-height) auto 0 0;
      z-index: 9;
      display: none;
      box-shadow: var(--shadow-md);
    }
    .sidebar.open {
      display: block;
    }
  }
</style>
