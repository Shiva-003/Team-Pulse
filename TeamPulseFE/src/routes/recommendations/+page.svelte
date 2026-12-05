<script lang="ts">
  import { onMount } from 'svelte';
  import Skeleton from '$lib/components/Skeleton.svelte';
  import { habits } from '$lib/store/habits.svelte';
  import { recommendations } from '$lib/store/recommendations.svelte';
  import { activityLabel, clockLabel } from '$lib/utils/formatters';
  import { toast } from '$lib/utils/toast';

  let busy = $state<string | null>(null);

  const titleOf = (habitId: string) => habits.habits.find((h) => h.id === habitId)?.title;
  // A habit that was deleted since has nothing to remind about, so it is left out.
  const items = $derived(recommendations.items.filter((r) => titleOf(r.habitId)));
  const learning = $derived(recommendations.learning.filter((r) => titleOf(r.habitId)));

  onMount(() => {
    void recommendations.load();
    if (habits.habits.length === 0) void habits.loadHabits();
  });

  async function act(habitId: string, what: 'accept' | 'dismiss') {
    busy = habitId;
    try {
      await recommendations[what](habitId);
      toast.success(what === 'accept' ? 'Reminder time saved.' : 'Suggestion dismissed.');
    } catch (err) {
      toast.fromError(err);
    } finally {
      busy = null;
    }
  }
</script>

<svelte:head><title>Recommendations · TeamPulse</title></svelte:head>

<div class="page">
  <div class="page-header">
    <h1>Recommendations</h1>
  </div>
  <p class="muted">
    We look at when you usually complete each habit and suggest the best time for a reminder. Only your own
    completions are used, and nobody else sees these suggestions.
  </p>

  {#if recommendations.error}
    <p class="alert alert-error" role="alert">{recommendations.error}</p>
  {:else if !recommendations.loaded}
    <Skeleton height="9rem" label="Loading recommendations…" />
  {:else}
    {#if items.length === 0}
      <div class="card">
        <p>
          No recommendations yet. Mark a habit as done once, and a suggestion for the best time to be reminded
          will appear here.
        </p>
      </div>
    {:else}
      <ul class="list">
        {#each items as r (r.habitId)}
          <li>
            <article class="card rec" aria-label="Recommendation for {titleOf(r.habitId)}">
              <header>
                <h2>{titleOf(r.habitId)}</h2>
                <span class="chip">{activityLabel(r.activityType)}</span>
              </header>
              <p class="best">
                Best time: <strong>{clockLabel(r.windowStart)} – {clockLabel(r.windowEnd)}</strong>
              </p>
              <p class="muted">
                You did this in that window {r.basedOn} of {r.outOf} times. Suggested reminder:
                <strong>{clockLabel(r.suggestedTime)}</strong>.
              </p>
              {#if r.status === 'accepted'}
                <p class="done" role="status">
                  ✓ Reminder time set to {clockLabel(r.reminderTime ?? r.suggestedTime)}
                </p>
              {:else}
                <div class="row">
                  <button
                    type="button"
                    class="btn"
                    disabled={busy === r.habitId}
                    onclick={() => act(r.habitId, 'accept')}
                  >
                    Accept {clockLabel(r.suggestedTime)}
                  </button>
                  <button
                    type="button"
                    class="btn btn-secondary"
                    disabled={busy === r.habitId}
                    onclick={() => act(r.habitId, 'dismiss')}
                  >
                    Not now
                  </button>
                </div>
              {/if}
            </article>
          </li>
        {/each}
      </ul>
    {/if}

    {#if learning.length > 0}
      <section aria-labelledby="learning-title">
        <h2 id="learning-title">Still learning</h2>
        <ul class="list">
          {#each learning as l (l.habitId)}
            <li class="card">
              <strong>{titleOf(l.habitId)}</strong>
              <span class="muted"> · {l.have} of {l.need} completions logged. Keep going!</span>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  {/if}
</div>

<style>
  .list {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .rec {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .rec header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }
  .rec h2 {
    margin: 0;
    font-size: 1.125rem;
  }
  .best {
    margin: 0;
  }
  .row {
    display: flex;
    gap: var(--space-2);
  }
  .done {
    margin: 0;
    color: var(--color-success, #1a7f37);
    font-weight: 600;
  }
</style>
