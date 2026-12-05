<script lang="ts">
  import { ApiError } from '$lib/services/apiClient';
  import type { Team, UserSummary } from '$lib/types/user';
  import { ROLES, type Role } from '$lib/types/user';
  import { validate, type FieldErrors } from '$lib/utils/forms';
  import { ROLE_LABEL } from '$lib/utils/role';
  import { createUserSchema, editUserSchema } from '$lib/validation/adminSchema';

  export interface UserFormValue {
    email: string;
    fullName: string;
    role: Role;
    isActive: boolean;
    password?: string;
    teamIds: string[];
  }

  interface Props {
    /** Present when editing an existing user. */
    user?: UserSummary;
    teams: Team[];
    /** The signed-in admin, who cannot demote or deactivate themselves. */
    selfId: string;
    onsave: (value: UserFormValue) => Promise<void>;
    oncancel: () => void;
  }
  let { user, teams, selfId, onsave, oncancel }: Props = $props();

  const editing = $derived(!!user);
  const isSelf = $derived(user?.id === selfId);

  // svelte-ignore state_referenced_locally
  let email = $state(user?.email ?? '');
  // svelte-ignore state_referenced_locally
  let fullName = $state(user?.fullName ?? '');
  // svelte-ignore state_referenced_locally
  let role = $state<Role>(user?.role ?? 'employee');
  // svelte-ignore state_referenced_locally
  let isActive = $state(user?.isActive ?? true);
  let password = $state('');
  let teamIds = $state<string[]>([]);

  let errors = $state<FieldErrors>({});
  let formError = $state<string | null>(null);
  let saving = $state(false);

  function toggleTeam(id: string, on: boolean) {
    teamIds = on ? [...teamIds, id] : teamIds.filter((t) => t !== id);
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    formError = null;
    const result = editing
      ? validate(editUserSchema, { fullName, role, isActive, password: password || undefined })
      : validate(createUserSchema, { email, fullName, role, password, teamIds });
    if (!result.ok) {
      errors = result.errors;
      return;
    }
    errors = {};
    saving = true;
    try {
      await onsave({
        email: 'email' in result.data ? result.data.email : email,
        fullName: result.data.fullName,
        role,
        isActive,
        password: password || undefined,
        teamIds,
      });
    } catch (err) {
      formError = err instanceof ApiError ? err.message : 'Could not save the user. Please try again.';
    } finally {
      saving = false;
    }
  }
</script>

<form class="card form" onsubmit={submit} novalidate aria-label={editing ? 'Edit user' : 'New user'}>
  <h3>{editing ? `Edit ${user?.fullName}` : 'New user'}</h3>
  {#if formError}<p class="alert alert-error" role="alert">{formError}</p>{/if}

  <div class="field">
    <label for="u-email">Email</label>
    <input
      id="u-email"
      class="input"
      type="email"
      bind:value={email}
      disabled={editing}
      aria-invalid={errors.email ? 'true' : undefined}
    />
    {#if errors.email}<p class="field-error">{errors.email}</p>{/if}
  </div>

  <div class="field">
    <label for="u-name">Full name</label>
    <input
      id="u-name"
      class="input"
      bind:value={fullName}
      aria-invalid={errors.fullName ? 'true' : undefined}
    />
    {#if errors.fullName}<p class="field-error">{errors.fullName}</p>{/if}
  </div>

  <div class="field">
    <label for="u-role">Role</label>
    <select id="u-role" class="input" bind:value={role} disabled={isSelf}>
      {#each ROLES as r (r)}<option value={r}>{ROLE_LABEL[r]}</option>{/each}
    </select>
    {#if isSelf}<p class="hint">You cannot change your own role.</p>{/if}
  </div>

  <div class="field">
    <label for="u-pw"
      >{editing ? 'New password (leave blank to keep the current one)' : 'Temporary password'}</label
    >
    <input
      id="u-pw"
      class="input"
      type="password"
      autocomplete="new-password"
      bind:value={password}
      aria-invalid={errors.password ? 'true' : undefined}
    />
    <p class="hint">At least 10 characters.{editing ? ' Setting one signs the user out everywhere.' : ''}</p>
    {#if errors.password}<p class="field-error">{errors.password}</p>{/if}
  </div>

  {#if editing}
    <label class="check">
      <input type="checkbox" bind:checked={isActive} disabled={isSelf} /> Account is active
      {#if isSelf}<span class="hint">(you cannot deactivate yourself)</span>{/if}
    </label>
  {:else if teams.length > 0}
    <fieldset>
      <legend>Add to teams (optional)</legend>
      {#each teams as t (t.id)}
        <label class="check">
          <input
            type="checkbox"
            checked={teamIds.includes(t.id)}
            onchange={(e) => toggleTeam(t.id, e.currentTarget.checked)}
          />
          {t.name}
        </label>
      {/each}
    </fieldset>
  {/if}

  <div class="row">
    <button type="submit" class="btn" disabled={saving}
      >{saving ? 'Saving…' : editing ? 'Save changes' : 'Create user'}</button
    >
    <button type="button" class="btn btn-secondary" onclick={oncancel}>Cancel</button>
  </div>
</form>

<style>
  .form {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    max-width: 32rem;
  }
  fieldset {
    margin: 0;
    padding: var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
  }
  legend {
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
  }
  .check {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .row {
    display: flex;
    gap: var(--space-2);
  }
</style>
