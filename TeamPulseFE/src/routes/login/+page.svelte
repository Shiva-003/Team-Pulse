<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { ApiError } from '$lib/services/apiClient';
  import { auth } from '$lib/store/auth.svelte';
  import { safeNext } from '$lib/utils/access';
  import { validate, type FieldErrors } from '$lib/utils/forms';
  import { loginSchema } from '$lib/validation/loginSchema';

  let email = $state('');
  let password = $state('');
  let errors = $state<FieldErrors>({});
  let formError = $state<string | null>(null);
  let submitting = $state(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    formError = null;
    const result = validate(loginSchema, { email, password });
    if (!result.ok) {
      errors = result.errors;
      return;
    }
    errors = {};
    submitting = true;
    try {
      await auth.login(result.data);
      await goto(safeNext(page.url.searchParams.get('next')), { replaceState: true });
    } catch (err) {
      formError = err instanceof ApiError ? err.message : 'Sign-in failed. Please try again.';
      password = '';
    } finally {
      submitting = false;
    }
  }
</script>

<svelte:head><title>Sign in · TeamPulse</title></svelte:head>

<div class="wrap">
  <form class="card login" onsubmit={submit} novalidate aria-labelledby="login-title">
    <div>
      <h1 id="login-title">Sign in to TeamPulse</h1>
      <p class="muted">Accounts are created by your administrator.</p>
    </div>

    {#if formError ?? auth.error}
      <p class="alert alert-error" role="alert">{formError ?? auth.error}</p>
    {/if}

    <div class="field">
      <label for="email">Email</label>
      <input
        id="email"
        class="input"
        type="email"
        autocomplete="username"
        bind:value={email}
        aria-invalid={errors.email ? 'true' : undefined}
        aria-describedby={errors.email ? 'email-error' : undefined}
      />
      {#if errors.email}<p id="email-error" class="field-error">{errors.email}</p>{/if}
    </div>

    <div class="field">
      <label for="password">Password</label>
      <input
        id="password"
        class="input"
        type="password"
        autocomplete="current-password"
        bind:value={password}
        aria-invalid={errors.password ? 'true' : undefined}
        aria-describedby={errors.password ? 'password-error' : undefined}
      />
      {#if errors.password}<p id="password-error" class="field-error">{errors.password}</p>{/if}
    </div>

    <button type="submit" class="btn" disabled={submitting}>{submitting ? 'Signing in…' : 'Sign in'}</button>
  </form>
</div>

<style>
  .wrap {
    display: grid;
    place-items: center;
    min-height: 100vh;
    padding: var(--space-4);
  }
  .login {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    width: 100%;
    max-width: 24rem;
    padding: var(--space-5);
  }
</style>
