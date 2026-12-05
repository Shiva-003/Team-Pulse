import { challenges } from './challenges.svelte';
import { habits } from './habits.svelte';
import { insights } from './insights.svelte';
import { notifications } from './notifications.svelte';
import { recommendations } from './recommendations.svelte';

// Clears data loaded for the previous user, so the next person on a shared browser never sees it.
export function resetUserData(): void {
  habits.reset();
  challenges.reset();
  insights.reset();
  notifications.reset();
  recommendations.reset();
}
