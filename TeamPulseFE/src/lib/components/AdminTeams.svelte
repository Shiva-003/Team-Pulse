<script lang="ts">
  import { onMount } from 'svelte';
  import { adminService } from '$lib/services/adminService';
  import { ApiError, toApiError } from '$lib/services/apiClient';
  import { ui } from '$lib/store/ui.svelte';
  import type { Team, TeamMember, UserSummary } from '$lib/types/user';
  import { validate, type FieldErrors } from '$lib/utils/forms';
  import { pluralize } from '$lib/utils/formatters';
  import { toast } from '$lib/utils/toast';
  import { teamSchema } from '$lib/validation/adminSchema';

  /** Managers only see members of their own teams. */
  let { limited = false }: { limited?: boolean } = $props();

  let teams = $state<Team[]>([]);
  let managers = $state<UserSummary[]>([]);
  let candidates = $state<(TeamMember & { isActive?: boolean })[]>([]);
  let loading = $state(false);
  let error = $state<string | null>(null);

  // create / edit form
  let formOpen = $state(false);
  let editingId = $state<string | null>(null);
  let name = $state('');
  let managerId = $state('');
  let errors = $state<FieldErrors>({});
  let formError = $state<string | null>(null);
  let saving = $state(false);

  // members panel
  let openTeam = $state<Team | null>(null);
  let members = $state<TeamMember[]>([]);
  let addUserId = $state('');

  const managerName = (id: string | null) =>
    managers.find((m) => m.id === id)?.fullName ?? (id ? 'Unknown' : '—');
  // Managers' candidate list has no isActive field (the API only sends active people), so only hide inactive when it says so.
  const nonMembers = $derived(
    candidates.filter((u) => u.isActive !== false && !members.some((m) => m.id === u.id)),
  );

  async function loadCandidates(teamId: string) {
    if (!limited) return;
    try {
      candidates = await adminService.listCandidates(teamId);
    } catch {
      candidates = [];
    }
  }

  async function load() {
    loading = true;
    error = null;
    try {
      teams = await adminService.listTeams();
    } catch (err) {
      error = toApiError(err).message;
    } finally {
      loading = false;
    }
  }

  onMount(async () => {
    void load();
    if (limited) return;
    try {
      const users = (await adminService.listUsers({ pageSize: 100 })).items;
      candidates = users;
      managers = users.filter((u) => u.isActive && (u.role === 'manager' || u.role === 'admin'));
    } catch {
      // pickers stay empty
    }
  });

  function openForm(team?: Team) {
    editingId = team?.id ?? null;
    name = team?.name ?? '';
    managerId = team?.managerId ?? '';
    errors = {};
    formError = null;
    formOpen = true;
  }

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    const result = validate(teamSchema, { name, managerId: managerId || null });
    if (!result.ok) {
      errors = result.errors;
      return;
    }
    errors = {};
    saving = true;
    try {
      if (editingId) await adminService.updateTeam(editingId, result.data);
      else await adminService.createTeam(result.data.name, result.data.managerId);
      toast.success(editingId ? 'Team updated.' : 'Team created.');
      formOpen = false;
      await load();
    } catch (err) {
      formError = err instanceof ApiError ? err.message : 'Could not save the team.';
    } finally {
      saving = false;
    }
  }

  async function showMembers(team: Team) {
    openTeam = team;
    members = [];
    try {
      members = await adminService.listMembers(team.id);
      await loadCandidates(team.id);
    } catch (err) {
      toast.fromError(err);
    }
  }

  async function addMember() {
    if (!openTeam || !addUserId) return;
    try {
      await adminService.addMember(openTeam.id, addUserId);
      addUserId = '';
      await showMembers(openTeam);
      await load();
    } catch (err) {
      toast.fromError(err);
    }
  }

  async function removeMember(m: TeamMember) {
    if (!openTeam) return;
    const ok = await ui.confirm({
      title: 'Remove from team?',
      message: `${m.fullName} will no longer be part of ${openTeam.name}. Their personal data is not affected.`,
      confirmLabel: 'Remove',
    });
    if (!ok) return;
    try {
      await adminService.removeMember(openTeam.id, m.id);
      await showMembers(openTeam);
      await load();
    } catch (err) {
      toast.fromError(err);
    }
  }
</script>

<section class="panel" aria-labelledby="teams-title">
  <div class="page-header">
    <h2 id="teams-title">{limited ? 'My team' : 'Teams'}</h2>
    {#if !limited && !formOpen}<button type="button" class="btn" onclick={() => openForm()}>New team</button
      >{/if}
  </div>

  {#if formOpen && !limited}
    <form class="card form" onsubmit={submit} novalidate aria-label={editingId ? 'Edit team' : 'New team'}>
      <h3>{editingId ? 'Edit team' : 'New team'}</h3>
      {#if formError}<p class="alert alert-error" role="alert">{formError}</p>{/if}
      <div class="field">
        <label for="t-name">Team name</label>
        <input id="t-name" class="input" bind:value={name} aria-invalid={errors.name ? 'true' : undefined} />
        {#if errors.name}<p class="field-error">{errors.name}</p>{/if}
      </div>
      <div class="field">
        <label for="t-manager">Manager</label>
        <select id="t-manager" class="input" bind:value={managerId}>
          <option value="">No manager</option>
          {#each managers as m (m.id)}<option value={m.id}>{m.fullName}</option>{/each}
        </select>
      </div>
      <div class="row">
        <button type="submit" class="btn" disabled={saving}>{saving ? 'Saving…' : 'Save team'}</button>
        <button type="button" class="btn btn-secondary" onclick={() => (formOpen = false)}>Cancel</button>
      </div>
    </form>
  {/if}

  {#if error}
    <p class="alert alert-error" role="alert">{error}</p>
  {:else if loading && teams.length === 0}
    <p class="muted" role="status">Loading teams…</p>
  {:else if teams.length === 0}
    <p class="muted">{limited ? 'You do not manage a team yet.' : 'No teams yet.'}</p>
  {:else}
    <div class="scroll">
      <table class="data">
        <caption class="sr-only">Teams</caption>
        <thead>
          <tr
            ><th scope="col">Team</th>{#if !limited}<th scope="col">Manager</th>{/if}<th scope="col"
              >Members</th
            ><th scope="col"><span class="sr-only">Actions</span></th></tr
          >
        </thead>
        <tbody>
          {#each teams as t (t.id)}
            <tr>
              <td>{t.name}</td>
              {#if !limited}<td>{managerName(t.managerId)}</td>{/if}
              <td>{pluralize(t.memberCount, 'member')}</td>
              <td class="actions">
                <button
                  type="button"
                  class="btn btn-secondary btn-small"
                  aria-label="Members of {t.name}"
                  onclick={() => showMembers(t)}>Members</button
                >
                {#if !limited}
                  <button
                    type="button"
                    class="btn btn-secondary btn-small"
                    aria-label="Edit {t.name}"
                    onclick={() => openForm(t)}>Edit</button
                  >
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}

  {#if openTeam}
    <section class="card members" aria-label="Members of {openTeam.name}">
      <div class="page-header">
        <h3>{openTeam.name} members</h3>
        <button type="button" class="btn btn-secondary btn-small" onclick={() => (openTeam = null)}
          >Close</button
        >
      </div>
      <p class="hint">Names and roles only. Wellness data is never shown here.</p>
      {#if members.length === 0}
        <p class="muted">No members yet.</p>
      {:else}
        <ul class="plain">
          {#each members as m (m.id)}
            <li>
              {m.fullName} <span class="muted">· {m.email}</span>
              <button
                type="button"
                class="btn btn-secondary btn-small"
                aria-label="Remove {m.fullName}"
                onclick={() => removeMember(m)}>Remove</button
              >
            </li>
          {/each}
        </ul>
      {/if}
      <div class="add">
        <div class="field">
          <label for="t-add">Add a member</label>
          <select id="t-add" class="input" bind:value={addUserId}>
            <option value="">Choose a person…</option>
            {#each nonMembers as u (u.id)}<option value={u.id}>{u.fullName}</option>{/each}
          </select>
        </div>
        <button type="button" class="btn btn-small" disabled={!addUserId} onclick={addMember}>Add</button>
      </div>
    </section>
  {/if}
</section>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .form,
  .members {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    max-width: 36rem;
  }
  .row,
  .actions {
    display: flex;
    gap: var(--space-2);
  }
  .scroll {
    overflow-x: auto;
  }
  .plain {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .plain li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .add {
    display: flex;
    align-items: flex-end;
    gap: var(--space-2);
  }
</style>
