<script lang="ts">
  import type { IndividualEntry, LeaderboardView, TeamEntry } from '$lib/types/challenge';
  import { formatNumber } from '$lib/utils/formatters';

  interface Props {
    view: LeaderboardView;
    entries: Array<IndividualEntry | TeamEntry>;
    /** Marks the signed-in user's row (individual view). */
    currentUserId?: string;
    caption?: string;
  }
  let { view, entries, currentUserId, caption }: Props = $props();

  const isIndividual = (e: IndividualEntry | TeamEntry): e is IndividualEntry => 'userId' in e;
</script>

{#if entries.length === 0}
  <p class="muted">No scores yet. Standings appear once people complete activities.</p>
{:else}
  <table class="data">
    <caption class={caption ? '' : 'sr-only'}
      >{caption ?? (view === 'team' ? 'Team standings' : 'Individual standings')}</caption
    >
    <thead>
      <tr>
        <th scope="col">Rank</th>
        <th scope="col">{view === 'team' ? 'Team' : 'Name'}</th>
        {#if view === 'individual'}<th scope="col">Team</th>{/if}
        {#if view === 'team'}<th scope="col">Participants</th><th scope="col">Average</th>{/if}
        <th scope="col">Score</th>
      </tr>
    </thead>
    <tbody>
      {#each entries as e (isIndividual(e) ? e.userId : e.teamId)}
        {@const mine = isIndividual(e) && e.userId === currentUserId}
        <tr class:mine aria-current={mine ? 'true' : undefined}>
          <td>{e.rank}</td>
          {#if isIndividual(e)}
            <td
              >{e.name}{#if mine}<span class="chip chip-info you">You</span>{/if}</td
            >
            <td class="muted">{e.teamName ?? '—'}</td>
          {:else}
            <td>{e.teamName}</td>
            <td>{formatNumber(e.participants)}</td>
            <td>{e.average}</td>
          {/if}
          <td><strong>{formatNumber(e.score)}</strong></td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<style>
  .mine {
    background: var(--color-primary-soft);
  }
  .you {
    margin-left: var(--space-2);
  }
  caption {
    padding-bottom: var(--space-2);
    text-align: left;
    font-weight: var(--weight-medium);
  }
</style>
