<script lang="ts">
  import { ApiError } from '$lib/services/apiClient';
  import { authService } from '$lib/services/authService';
  import { auth } from '$lib/store/auth.svelte';
  import { validate, type FieldErrors } from '$lib/utils/forms';
  import { allMyTeams } from '$lib/utils/teams';
  import { ROLE_LABEL } from '$lib/utils/role';
  import { toast } from '$lib/utils/toast';
  import { profileSchema } from '$lib/validation/profileSchema';

  const user = $derived(auth.user!);
  const teams = $derived(allMyTeams(user));

  let fullName = $state(auth.user?.fullName ?? '');
  let nameErrors = $state<FieldErrors>({});
  let nameError = $state<string | null>(null);
  let savingName = $state(false);

  let currentPassword = $state('');
  let newPassword = $state('');
  let confirmPassword = $state('');
  let pwErrors = $state<FieldErrors>({});
  let pwError = $state<string | null>(null);
  let savingPw = $state(false);

  async function saveName(e: SubmitEvent) {
    e.preventDefault();
    nameError = null;
    const result = validate(profileSchema, { fullName });
    if (!result.ok) {
      nameErrors = result.errors;
      return;
    }
    nameErrors = {};
    savingName = true;
    try {
      auth.setUser(await authService.updateProfile({ fullName: result.data.fullName }));
      toast.success('Name updated.');
    } catch (err) {
      nameError = err instanceof ApiError ? err.message : 'Could not update your name.';
    } finally {
      savingName = false;
    }
  }

  async function savePassword(e: SubmitEvent) {
    e.preventDefault();
    pwError = null;
    const result = validate(profileSchema, { currentPassword, newPassword });
    const errors: FieldErrors = result.ok ? {} : { ...result.errors };
    if (newPassword && newPassword !== confirmPassword) errors.confirmPassword = 'The passwords do not match';
    if (Object.keys(errors).length > 0 || !result.ok) {
      pwErrors = errors;
      return;
    }
    pwErrors = {};
    savingPw = true;
    try {
      auth.setUser(
        await authService.updateProfile({
          currentPassword: result.data.currentPassword,
          newPassword: result.data.newPassword,
        }),
      );
      currentPassword = newPassword = confirmPassword = '';
      toast.success('Password changed. Your other devices have been signed out.');
    } catch (err) {
      pwError = err instanceof ApiError ? err.message : 'Could not change your password.';
    } finally {
      savingPw = false;
    }
  }
</script>

<svelte:head><title>Profile · TeamPulse</title></svelte:head>

<div class="page">
  <div class="page-header"><h1>Profile</h1></div>

  <section class="card summary" aria-labelledby="acct-title">
    <h2 id="acct-title">Account</h2>
    <dl>
      <dt>Email</dt>
      <dd>{user.email}</dd>
      <dt>Role</dt>
      <dd>{ROLE_LABEL[user.role]}</dd>
      <dt>Teams</dt>
      <dd>{teams.length ? teams.map((t) => t.name).join(', ') : 'None'}</dd>
    </dl>
    <p class="hint">Your email, role and teams are managed by an administrator.</p>
  </section>

  <form class="card form" onsubmit={saveName} novalidate aria-labelledby="name-title">
    <h2 id="name-title">Your name</h2>
    {#if nameError}<p class="alert alert-error" role="alert">{nameError}</p>{/if}
    <div class="field">
      <label for="p-name">Full name</label>
      <input
        id="p-name"
        class="input"
        bind:value={fullName}
        aria-invalid={nameErrors.fullName ? 'true' : undefined}
      />
      {#if nameErrors.fullName}<p class="field-error">{nameErrors.fullName}</p>{/if}
    </div>
    <div>
      <button type="submit" class="btn" disabled={savingName}>{savingName ? 'Saving…' : 'Save name'}</button>
    </div>
  </form>

  <form class="card form" onsubmit={savePassword} novalidate aria-labelledby="pw-title">
    <h2 id="pw-title">Change password</h2>
    {#if pwError}<p class="alert alert-error" role="alert">{pwError}</p>{/if}
    <div class="field">
      <label for="p-current">Current password</label>
      <input
        id="p-current"
        class="input"
        type="password"
        autocomplete="current-password"
        bind:value={currentPassword}
        aria-invalid={pwErrors.currentPassword ? 'true' : undefined}
      />
      {#if pwErrors.currentPassword}<p class="field-error">{pwErrors.currentPassword}</p>{/if}
    </div>
    <div class="field">
      <label for="p-new">New password</label>
      <input
        id="p-new"
        class="input"
        type="password"
        autocomplete="new-password"
        bind:value={newPassword}
        aria-invalid={pwErrors.newPassword ? 'true' : undefined}
      />
      <p class="hint">At least 10 characters.</p>
      {#if pwErrors.newPassword}<p class="field-error">{pwErrors.newPassword}</p>{/if}
    </div>
    <div class="field">
      <label for="p-confirm">Confirm new password</label>
      <input
        id="p-confirm"
        class="input"
        type="password"
        autocomplete="new-password"
        bind:value={confirmPassword}
        aria-invalid={pwErrors.confirmPassword ? 'true' : undefined}
      />
      {#if pwErrors.confirmPassword}<p class="field-error">{pwErrors.confirmPassword}</p>{/if}
    </div>
    <div>
      <button type="submit" class="btn" disabled={savingPw}>{savingPw ? 'Saving…' : 'Change password'}</button
      >
    </div>
  </form>
</div>

<style>
  .summary,
  .form {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    max-width: 36rem;
  }
  dl {
    display: grid;
    grid-template-columns: 6rem 1fr;
    gap: var(--space-2) var(--space-3);
    margin: 0;
  }
  dt {
    color: var(--color-text-muted);
  }
  dd {
    margin: 0;
  }
</style>
