import { toApiError } from '$lib/services/apiClient';
import { insightService } from '$lib/services/insightService';
import type { AnalyticsQuery, Dashboard, TeamSummary, UserSummary } from '$lib/types/analytics';

class InsightsStore {
  dashboard = $state<Dashboard | null>(null);
  mine = $state<UserSummary | null>(null);
  team = $state<TeamSummary | null>(null);
  loading = $state(false);
  error = $state<string | null>(null);

  async loadDashboard(query: AnalyticsQuery = {}): Promise<void> {
    await this.#run(async () => {
      this.dashboard = await insightService.dashboard(query);
    });
  }

  async loadMine(query: AnalyticsQuery = {}): Promise<void> {
    await this.#run(async () => {
      this.mine = await insightService.mySummary(query);
    });
  }

  async loadTeam(teamId: string, query: AnalyticsQuery = {}): Promise<void> {
    await this.#run(async () => {
      this.team = await insightService.teamSummary(teamId, query);
    });
  }

  async #run(fn: () => Promise<void>): Promise<void> {
    this.loading = true;
    this.error = null;
    try {
      await fn();
    } catch (err) {
      this.error = toApiError(err).message;
    } finally {
      this.loading = false;
    }
  }

  reset(): void {
    this.dashboard = null;
    this.mine = null;
    this.team = null;
    this.error = null;
  }
}

export const insights = new InsightsStore();
