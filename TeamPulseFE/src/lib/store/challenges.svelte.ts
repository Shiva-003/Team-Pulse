import { toApiError } from '$lib/services/apiClient';
import { challengeService } from '$lib/services/challengeService';
import type { Challenge, ChallengeStatus, NewChallenge } from '$lib/types/challenge';
import type { ActivityType } from '$lib/types/common';

export interface ChallengeFilter {
  status?: ChallengeStatus;
  activityType?: ActivityType;
  page?: number;
  pageSize?: number;
}

class ChallengesStore {
  items = $state<Challenge[]>([]);
  total = $state(0);
  page = $state(1);
  pageSize = $state(12);
  loading = $state(false);
  error = $state<string | null>(null);

  async load(filter: ChallengeFilter = {}): Promise<void> {
    this.loading = true;
    this.error = null;
    try {
      const result = await challengeService.list({ pageSize: this.pageSize, ...filter });
      this.items = result.items;
      this.total = result.total;
      this.page = result.page;
    } catch (err) {
      this.error = toApiError(err).message;
    } finally {
      this.loading = false;
    }
  }

  async create(input: NewChallenge): Promise<Challenge> {
    const created = await challengeService.create(input);
    this.items = [created, ...this.items];
    this.total += 1;
    return created;
  }

  async join(id: string): Promise<void> {
    const res = await challengeService.join(id);
    this.#patch(id, (c) => ({
      ...c,
      joined: true,
      participantCount: res.alreadyJoined ? c.participantCount : c.participantCount + 1,
    }));
  }

  async leave(id: string): Promise<void> {
    await challengeService.leave(id);
    this.#patch(id, (c) => ({ ...c, joined: false, participantCount: Math.max(0, c.participantCount - 1) }));
  }

  reset(): void {
    this.items = [];
    this.total = 0;
    this.page = 1;
    this.error = null;
  }

  #patch(id: string, fn: (c: Challenge) => Challenge): void {
    this.items = this.items.map((c) => (c.id === id ? fn(c) : c));
  }
}

export const challenges = new ChallengesStore();
