<script lang="ts">
  import { onMount } from 'svelte';
  import Pager from './Pager.svelte';
  import UserForm, { type UserFormValue } from './UserForm.svelte';
  import { adminService } from '$lib/services/adminService';
  import { toApiError } from '$lib/services/apiClient';
  import { auth } from '$lib/store/auth.svelte';
  import { ROLES, type Role, type Team, type UserSummary } from '$lib/types/user';
  import { ROLE_LABEL } from '$lib/utils/role';
  import { toast } from '$lib/utils/toast';

  const PAGE_SIZE = 20;
  let users = $state<UserSummary[]>([]);
  let total = $state(0);
  let page = $state(1);
  let teams = $state<Team[]>([]);
  let q = $state('');
  let roleFilter = $state<Role | ''>('');
  let loading = $state(false);
  let error = $state<string | null>(null);

  let creating = $state(false);
  let editing = $state<UserSummary | null>(null);

  const selfId = $derived(auth.user!.id);

  async function load() {
    loading = true;
    error = null;
    try {
      const res = await adminService.listUsers({
        q: q.trim() || undefined,
        role: roleFilter || undefined,
        page,
        pageSize: PAGE_SIZE,
      });
      users = res.items;
      total = res.total;
    } catch (err) {
      error = toApiError(err).message;
    } finally {
      loading = false;
    }
  }

  onMount(async () => {
    void load();
    try {
      teams = await adminService.listTeams();
    } catch {
      /* team checkboxes are optional */
    }
  });

  function search(e: SubmitEvent) {
    e.preventDefault();
    page = 1;
    void load();
  }

  async function create(v: UserFormValue) {
    await adminService.createUser({
      email: v.email,
      fullName: v.fullName,
      role: v.role,
      password: v.password!,
      teamIds: v.teamIds,
    });
    toast.success('User created.');
    creating = false;
    await load();
  }

  async function save(v: UserFormValue) {
    if (!editing) return;
    await adminService.updateUser(editing.id, {
      fullName: v.fullName,
      role: v.role,
      isActive: v.isActive,
      password: v.password,
    });
    toast.success('User updated.');
    editing = null;
    await load();
  }
</script>

<section class="panel" aria-labelledby="users-title">
  <div class="page-header">
    <h2 id="users-title">Users</h2>
    {#if !creating && !editing}
      <button type="button" class="btn" onclick={() => (creating = true)}>New user</button>
    {/if}
  </div>
  <p class="hint">
    There is no self-registration: accounts are created here. Passwords set here are temporary.
  </p>

  {#if creating}
    <UserForm {teams} {selfId} onsave={create} oncancel={() => (creating = false)} />
  {:else if editing}
    {#key editing.id}
      <UserForm user={editing} {teams} {selfId} onsave={save} oncancel={() => (editing = null)} />
    {/key}
  {/if}

  <form class="filters" role="search" aria-label="Find users" onsubmit={search}>
    <div class="field">
      <label for="au-q">Search name or email</label>
      <input id="au-q" class="input" type="search" bind:value={q} />
    </div>
    <div class="field">
      <label for="au-role">Role</label>
      <select
        id="au-role"
        class="input"
        bind:value={roleFilter}
        onchange={() => {
          page = 1;
          void load();
        }}
      >
        <option value="">All roles</option>
        {#each ROLES as r (r)}<option value={r}>{ROLE_LABEL[r]}</option>{/each}
      </select>
    </div>
    <button type="submit" class="btn btn-secondary btn-small">Search</button>
  </form>

  {#if error}
    <p class="alert alert-error" role="alert">{error}</p>
  {:else if loading && users.length === 0}
    <p class="muted" role="status">Loading users…</p>
  {:else if users.length === 0}
    <p class="muted">No users match.</p>
  {:else}
    <div class="scroll">
      <table class="data">
        <caption class="sr-only">Users</caption>
        <thead>
          <tr>
            <th scope="col">Name</th><th scope="col">Email</th><th scope="col">Role</th><th scope="col"
              >Status</th
            >
            <th scope="col"><span class="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {#each users as u (u.id)}
            <tr>
              <td
                >{u.fullName}{#if u.id === selfId}<span class="chip chip-info you">You</span>{/if}</td
              >
              <td>{u.email}</td>
              <td>{ROLE_LABEL[u.role]}</td>
              <td
                ><span class="chip" class:chip-success={u.isActive} class:chip-warning={!u.isActive}
                  >{u.isActive ? 'Active' : 'Inactive'}</span
                ></td
              >
              <td>
                <button
                  type="button"
                  class="btn btn-secondary btn-small"
                  aria-label="Edit {u.fullName}"
                  onclick={() => {
                    creating = false;
                    editing = u;
                  }}>Edit</button
                >
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    <Pager
      {page}
      pageSize={PAGE_SIZE}
      {total}
      onpage={(p) => {
        page = p;
        void load();
      }}
    />
  {/if}
</section>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-3);
  }
  .scroll {
    overflow-x: auto;
  }
  .you {
    margin-left: var(--space-2);
  }
</style>
