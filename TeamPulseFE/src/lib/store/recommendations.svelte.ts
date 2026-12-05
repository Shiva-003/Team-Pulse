import { toApiError } from '$lib/services/apiClient';
import { recommendationService } from '$lib/services/recommendationService';
import type { LearningHabit, Recommendation } from '$lib/types/recommendation';

class RecommendationsStore {
  items = $state<Recommendation[]>([]);
  learning = $state<LearningHabit[]>([]);
  loading = $state(false);
  loaded = $state(false);
  error = $state<string | null>(null);

  async load(): Promise<void> {
    this.loading = true;
    this.error = null;
    try {
      const result = await recommendationService.list();
      this.items = result.items;
      this.learning = result.learning;
      this.loaded = true;
    } catch (err) {
      this.error = toApiError(err).message;
    } finally {
      this.loading = false;
    }
  }

  async accept(habitId: string): Promise<void> {
    const accepted = await recommendationService.accept(habitId);
    this.items = this.items.map((r) => (r.habitId === habitId ? accepted : r));
  }

  async dismiss(habitId: string): Promise<void> {
    await recommendationService.dismiss(habitId);
    this.items = this.items.filter((r) => r.habitId !== habitId);
  }

  reset(): void {
    this.items = [];
    this.learning = [];
    this.loaded = false;
    this.error = null;
  }
}

export const recommendations = new RecommendationsStore();
