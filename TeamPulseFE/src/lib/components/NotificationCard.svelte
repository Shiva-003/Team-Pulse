<script lang="ts">
  import type { AppNotification } from '$lib/types/notification';
  import { timeAgo } from '$lib/utils/date';

  interface Props {
    notification: AppNotification;
    onread?: (n: AppNotification) => void;
  }
  let { notification, onread }: Props = $props();

  const ICON: Record<AppNotification['type'], string> = {
    streak_milestone: '🔥',
    badge_awarded: '🏅',
    challenge_announced: '📣',
    challenge_reminder: '⏰',
  };
</script>

<article class="card note" class:unread={!notification.read}>
  <span class="icon" aria-hidden="true">{ICON[notification.type] ?? '🔔'}</span>
  <div class="body">
    <h3>
      {notification.title}
      {#if !notification.read}<span class="chip chip-info">New</span>{/if}
    </h3>
    <p>{notification.body}</p>
    <p class="hint">{timeAgo(notification.createdAt)}</p>
  </div>
  {#if !notification.read}
    <button type="button" class="btn btn-secondary btn-small" onclick={() => onread?.(notification)}
      >Mark read</button
    >
  {/if}
</article>

<style>
  .note {
    display: flex;
    align-items: flex-start;
    gap: var(--space-3);
  }
  .unread {
    border-left: 4px solid var(--color-primary);
  }
  .icon {
    font-size: var(--text-xl);
  }
  .body {
    flex: 1;
  }
  h3 {
    font-size: var(--text-base);
  }
</style>
