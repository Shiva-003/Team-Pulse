<script lang="ts">
  import '../app.css';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import Navbar from '$lib/components/Navbar.svelte';
  import Sidebar from '$lib/components/Sidebar.svelte';
  import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
  import Toasts from '$lib/components/Toasts.svelte';
  import { auth } from '$lib/store/auth.svelte';
  import { notifications } from '$lib/store/notifications.svelte';
  import { resetUserData } from '$lib/store/reset';
  import { ui } from '$lib/store/ui.svelte';
  import { LOGIN_PATH } from '$lib/utils/access';

  let { children } = $props();

  const path = $derived(page.url.pathname);
  const onLogin = $derived(path === LOGIN_PATH);

  // go to sign-in if the session ends while the app is open
  $effect(() => {
    if (auth.status === 'anonymous' && !onLogin) {
      void goto(`${LOGIN_PATH}?next=${encodeURIComponent(path)}`, { replaceState: true });
    }
  });

  // poll the unread count only while signed in
  $effect(() => {
    if (auth.isAuthenticated) {
      notifications.startPolling();
      return () => notifications.stopPolling();
    }
    resetUserData();
  });

  async function signOut() {
    await auth.logout();
    ui.toggleSidebar(false);
    await goto(LOGIN_PATH);
  }
</script>

{#if auth.isAuthenticated && auth.user && !onLogin}
  <a class="skip" href="#main">Skip to content</a>
  <div class="shell">
    <Navbar
      user={auth.user}
      unread={notifications.unread}
      menuOpen={ui.sidebarOpen}
      onmenu={() => ui.toggleSidebar()}
      onlogout={signOut}
    />
    <div class="body">
      <Sidebar
        user={auth.user}
        currentPath={path}
        open={ui.sidebarOpen}
        onnavigate={() => ui.toggleSidebar(false)}
      />
      <main id="main" tabindex="-1">
        {@render children()}
      </main>
    </div>
  </div>
{:else}
  {@render children()}
{/if}

<Toasts />
<ConfirmDialog />

<style>
  .shell {
    min-height: 100vh;
  }
  .body {
    display: flex;
    min-height: calc(100vh - var(--navbar-height));
  }
  main {
    flex: 1;
    min-width: 0;
    padding: var(--space-5) var(--space-5) var(--space-8);
  }
  .skip {
    position: absolute;
    left: var(--space-2);
    top: -3rem;
    z-index: 100;
    padding: var(--space-2) var(--space-3);
    color: var(--color-on-primary);
    background: var(--color-primary);
    border-radius: var(--radius-sm);
  }
  .skip:focus {
    top: var(--space-2);
  }
  @media (max-width: 48rem) {
    main {
      padding: var(--space-4);
    }
  }
</style>
