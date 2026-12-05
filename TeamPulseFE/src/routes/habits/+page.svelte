<script lang="ts">
  import Skeleton from '$lib/components/Skeleton.svelte';
  import { onMount } from 'svelte';
  import FilterBar from '$lib/components/FilterBar.svelte';
  import GoalCard from '$lib/components/GoalCard.svelte';
  import GoalForm from '$lib/components/GoalForm.svelte';
  import HabitCard from '$lib/components/HabitCard.svelte';
  import HabitForm, { type HabitFormValue } from '$lib/components/HabitForm.svelte';
  import type { ActivityType } from '$lib/types/common';
  import type { Goal, Habit, NewGoal } from '$lib/types/habit';
  import { auth } from '$lib/store/auth.svelte';
  import { habits } from '$lib/store/habits.svelte';
  import { ui } from '$lib/store/ui.svelte';
  import { canCompleteHabit, canEditHabit } from '$lib/utils/habits';
  import { memberTeams } from '$lib/utils/teams';
  import { toast } from '$lib/utils/toast';

  let activityType = $state<ActivityType | ''>('');
  let editingHabit = $state<Habit | null>(null);
  let creatingHabit = $state(false);
  let editingGoal = $state<Goal | null>(null);
  let creatingGoal = $state(false);
  let busyId = $state<string | null>(null);

  const user = $derived(auth.user!);
  const teams = $derived(memberTeams(user));

  const load = () => habits.loadHabits({ activityType: activityType || undefined });

  onMount(() => {
    void load();
    void habits.loadGoals();
  });

  async function complete(habit: Habit) {
    busyId = habit.id;
    try {
      const { streak, duplicate } = await habits.complete(habit.id);
      if (duplicate) toast.info(`"${habit.title}" was already recorded today.`);
      else
        toast.success(
          streak.current > 1 ? `Done! ${streak.current} days in a row.` : `Done! "${habit.title}" recorded.`,
        );
    } catch (err) {
      toast.fromError(err, 'Could not record that. Please try again.');
    } finally {
      busyId = null;
    }
  }

  async function saveHabit(value: HabitFormValue) {
    if (editingHabit) {
      await habits.updateHabit(editingHabit.id, {
        title: value.title,
        description: value.description,
        activityType: value.activityType,
        isActive: value.isActive,
      });
      toast.success('Habit updated.');
      editingHabit = null;
    } else {
      await habits.createHabit({
        title: value.title,
        description: value.description,
        activityType: value.activityType,
        scope: value.scope,
        teamId: value.scope === 'team' ? value.teamId : undefined,
      });
      toast.success('Habit created.');
      creatingHabit = false;
    }
  }

  async function removeHabit(habit: Habit) {
    const ok = await ui.confirm({
      title: 'Delete habit?',
      message: `"${habit.title}" and its streak will be removed. This cannot be undone.`,
      confirmLabel: 'Delete',
    });
    if (!ok) return;
    try {
      await habits.removeHabit(habit.id);
      toast.success('Habit deleted.');
    } catch (err) {
      toast.fromError(err);
    }
  }

  async function saveGoal(value: NewGoal) {
    if (editingGoal) {
      await habits.updateGoal(editingGoal.id, value);
      toast.success('Goal updated.');
      editingGoal = null;
    } else {
      await habits.createGoal(value);
      toast.success('Goal created.');
      creatingGoal = false;
    }
  }

  async function removeGoal(goal: Goal) {
    const ok = await ui.confirm({
      title: 'Delete goal?',
      message: `The goal "${goal.title}" will be removed. Your completions are not affected.`,
      confirmLabel: 'Delete',
    });
    if (!ok) return;
    try {
      await habits.removeGoal(goal.id);
      toast.success('Goal deleted.');
    } catch (err) {
      toast.fromError(err);
    }
  }
</script>

<svelte:head><title>Habits · TeamPulse</title></svelte:head>

<div class="page">
  <div class="page-header">
    <h1>Habits</h1>
    {#if !creatingHabit && !editingHabit}
      <button type="button" class="btn" onclick={() => (creatingHabit = true)}>New habit</button>
    {/if}
  </div>

  {#if creatingHabit}
    <HabitForm {teams} onsave={saveHabit} oncancel={() => (creatingHabit = false)} />
  {:else if editingHabit}
    {#key editingHabit.id}
      <HabitForm habit={editingHabit} {teams} onsave={saveHabit} oncancel={() => (editingHabit = null)} />
    {/key}
  {/if}

  <FilterBar bind:activityType onchange={load} />

  {#if habits.error}
    <p class="alert alert-error" role="alert">{habits.error}</p>
  {:else if habits.loading && habits.habits.length === 0}
    <Skeleton height="12rem" label="Loading habits…" />
  {:else if habits.habits.length === 0}
    <div class="card">
      <p>
        {activityType
          ? 'No habits match this filter.'
          : 'You have no habits yet. Create one to start a streak.'}
      </p>
    </div>
  {:else}
    <ul class="grid">
      {#each habits.habits as habit (habit.id)}
        <li>
          <HabitCard
            {habit}
            streak={habits.streaks[habit.id]}
            busy={busyId === habit.id}
            canComplete={canCompleteHabit(habit, user)}
            canEdit={canEditHabit(habit, user)}
            oncomplete={complete}
            onedit={(h) => {
              creatingHabit = false;
              editingHabit = h;
            }}
            ondelete={removeHabit}
          />
        </li>
      {/each}
    </ul>
  {/if}

  <!-- shown after the habits have loaded, so it does not jump down when the habit grid appears -->
  {#if !(habits.loading && habits.habits.length === 0)}
    <section class="goals" aria-labelledby="goals-title">
      <div class="page-header">
        <h2 id="goals-title">Goals</h2>
        {#if !creatingGoal && !editingGoal}
          <button type="button" class="btn btn-secondary" onclick={() => (creatingGoal = true)}
            >New goal</button
          >
        {/if}
      </div>
      <p class="hint">Goals are private to you. Progress counts your completions inside the goal's dates.</p>

      {#if creatingGoal}
        <GoalForm onsave={saveGoal} oncancel={() => (creatingGoal = false)} />
      {:else if editingGoal}
        {#key editingGoal.id}
          <GoalForm goal={editingGoal} onsave={saveGoal} oncancel={() => (editingGoal = null)} />
        {/key}
      {/if}

      {#if habits.goals.length === 0}
        <p class="muted">No goals yet.</p>
      {:else}
        <ul class="grid">
          {#each habits.goals as goal (goal.id)}
            <li>
              <GoalCard
                {goal}
                completed={habits.goalCounts[goal.id] ?? 0}
                onedit={(g) => {
                  creatingGoal = false;
                  editingGoal = g;
                }}
                ondelete={removeGoal}
              />
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}
</div>

<style>
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr));
    gap: var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .goals {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
</style>
