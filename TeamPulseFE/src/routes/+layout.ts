import { redirect } from '@sveltejs/kit';
import { auth } from '$lib/store/auth.svelte';
import { decideAccess } from '$lib/utils/access';
import type { LayoutLoad } from './$types';

// SPA only: pages are built in the browser
export const ssr = false;
export const prerender = false;

// Route guard, runs on every navigation
export const load: LayoutLoad = async ({ url }) => {
  await auth.init();
  const decision = decideAccess(url.pathname, auth.user);
  if (!decision.allow) redirect(307, decision.redirect);
};
