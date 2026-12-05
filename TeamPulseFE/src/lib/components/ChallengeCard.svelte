<script lang="ts">
  import type { Challenge, ChallengeStatus } from '$lib/types/challenge';
  import { formatRange } from '$lib/utils/date';
  import { activityLabel, pluralize } from '$lib/utils/formatters';

  interface Props {
    challenge: Challenge;
    /** Employees and managers can join; admins observe. */
    canJoin?: boolean;
    busy?: boolean;
    onjoin?: (challenge: Challenge) => void;
    onleave?: (challenge: Challenge) => void;
  }
  let { challenge, canJoin = false, busy = false, onjoin, onleave }: Props = $props();

  const STATUS: Record<ChallengeStatus, { label: string; cls: string }> = {
    upcoming: { label: 'Upcoming', cls: 'chip-info' },
    active: { label: 'Active', cls: 'chip-success' },
    completed: { label: 'Completed', cls: '' },
  };
  const status = $derived(STATUS[challenge.status]);
</script>

<article class="card challenge">
  <header>
    <h3><a href="/challenge/{challenge.id}">{challenge.title}</a></h3>
    <span class="chip {status.cls}">{status.label}</span>
  </header>

  {#if challenge.description}<p class="muted desc">{challenge.description}</p>{/if}

  <p class="meta muted">
    {formatRange(challenge.startDate, challenge.endDate)} · {activityLabel(challenge.activityType)} ·
    {pluralize(challenge.participantCount, 'participant')}
  </p>

  <div class="actions">
    {#if challenge.joined}
      <span class="chip chip-success">Joined</span>
      {#if challenge.status !== 'completed'}
        <button
          type="button"
          class="btn btn-secondary btn-small"
          disabled={busy}
          onclick={() => onleave?.(challenge)}>Leave</button
        >
      {/if}
    {:else if canJoin && challenge.status !== 'completed'}
      <button type="button" class="btn btn-small" disabled={busy} onclick={() => onjoin?.(challenge)}
        >Join</button
      >
    {/if}
    <a class="btn btn-secondary btn-small" href="/challenge/{challenge.id}">View standings</a>
  </div>
</article>

<style>
  .challenge {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }
  h3 {
    font-size: var(--text-base);
  }
  h3 a {
    color: inherit;
    text-decoration: none;
  }
  h3 a:hover {
    text-decoration: underline;
  }
  .meta {
    font-size: var(--text-sm);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
</style>
