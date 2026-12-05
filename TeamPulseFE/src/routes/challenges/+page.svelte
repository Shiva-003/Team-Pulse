<script lang="ts">
  import { onMount } from 'svelte';
  import ChallengeCard from '$lib/components/ChallengeCard.svelte';
  import ChallengeForm from '$lib/components/ChallengeForm.svelte';
  import FilterBar from '$lib/components/FilterBar.svelte';
  import Pager from '$lib/components/Pager.svelte';
  import { adminService } from '$lib/services/adminService';
  import { auth } from '$lib/store/auth.svelte';
  import { challenges } from '$lib/store/challenges.svelte';
  import { ui } from '$lib/store/ui.svelte';
  import type { Challenge, ChallengeStatus, NewChallenge } from '$lib/types/challenge';
  import type { ActivityType } from '$lib/types/common';
  import { hasPersonalView } from '$lib/utils/role';
  import { managedTeams, type TeamOption } from '$lib/utils/teams';
  import { toast } from '$lib/utils/toast';

  let status = $state<ChallengeStatus | ''>('');
  let activityType = $state<ActivityType | ''>('');
  let page = $state(1);
  let creating = $state(false);
  let busyId = $state<string | null>(null);
  let adminTeams = $state<TeamOption[]>([]);

  const user = $derived(auth.user!);
  const canTakePart = $derived(hasPersonalView(user));
  const canCreate = $derived(
    user.role === 'admin' || (user.role === 'manager' && user.managedTeamIds.length > 0),
  );
  const teamChoices = $derived(user.role === 'admin' ? adminTeams : managedTeams(user));

  const load = () =>
    challenges.load({ status: status || undefined, activityType: activityType || undefined, page });

  function filtersChanged() {
    page = 1;
    void load();
  }

  onMount(() => {
    void load();
  });

  async function openForm() {
    creating = true;
    if (user.role === 'admin' && adminTeams.length === 0) {
      try {
        adminTeams = (await adminService.listTeams()).map((t) => ({ id: t.id, name: t.name }));
      } catch (err) {
        toast.fromError(err, 'Could not load the team list.');
      }
    }
  }

  async function create(value: NewChallenge) {
    await challenges.create(value);
    toast.success('Challenge created. Team members have been notified.');
    creating = false;
  }

  async function join(c: Challenge) {
    busyId = c.id;
    try {
      await challenges.join(c.id);
      toast.success(`You joined "${c.title}". Points count from now on.`);
    } catch (err) {
      toast.fromError(err);
    } finally {
      busyId = null;
    }
  }

  async function leave(c: Challenge) {
    const ok = await ui.confirm({
      title: 'Leave challenge?',
      message: `You will be removed from "${c.title}" and your score there is lost.`,
      confirmLabel: 'Leave',
    });
    if (!ok) return;
    busyId = c.id;
    try {
      await challenges.leave(c.id);
      toast.success(`You left "${c.title}".`);
    } catch (err) {
      toast.fromError(err);
    } finally {
      busyId = null;
    }
  }
</script>

<svelte:head><title>Challenges · TeamPulse</title></svelte:head>

<div class="page">
  <div class="page-header">
    <h1>Challenges</h1>
    {#if canCreate && !creating}
      <button type="button" class="btn" onclick={openForm}>New challenge</button>
    {/if}
  </div>

  {#if !canTakePart}
    <p class="hint">
      As an admin, you follow challenges through the team standings. Individual scores are only visible to the
      people taking part.
    </p>
  {/if}

  {#if creating}
    <ChallengeForm
      teams={teamChoices}
      allowCompanyWide={user.role === 'admin'}
      onsave={create}
      oncancel={() => (creating = false)}
    />
  {/if}

  <FilterBar showStatus bind:status bind:activityType onchange={filtersChanged} />

  {#if challenges.error}
    <p class="alert alert-error" role="alert">{challenges.error}</p>
  {:else if challenges.loading && challenges.items.length === 0}
    <p class="muted" role="status">Loading challenges…</p>
  {:else if challenges.items.length === 0}
    <div class="card">
      <p>No challenges found{status || activityType ? ' for these filters' : ' yet'}.</p>
    </div>
  {:else}
    <ul class="grid">
      {#each challenges.items as challenge (challenge.id)}
        <li>
          <ChallengeCard
            {challenge}
            canJoin={canTakePart}
            busy={busyId === challenge.id}
            onjoin={join}
            onleave={leave}
          />
        </li>
      {/each}
    </ul>
    <Pager
      page={challenges.page}
      pageSize={challenges.pageSize}
      total={challenges.total}
      onpage={(p) => {
        page = p;
        void load();
      }}
    />
  {/if}
</div>

<style>
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(20rem, 1fr));
    gap: var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
  }
</style>
