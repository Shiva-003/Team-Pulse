import { toApiError } from '$lib/services/apiClient';
import { habitService, type HabitFilter } from '$lib/services/habitService';
import type { CompletionResult, Goal, Habit, NewGoal, NewHabit, Streak } from '$lib/types/habit';
import { toDay } from '$lib/utils/date';

class HabitsStore {
  habits = $state<Habit[]>([]);
  total = $state(0);
  /** streak by habit id */
  streaks = $state<Record<string, Streak>>({});
  goals = $state<Goal[]>([]);
  /** matching completions inside each goal's date range, by goal id */
  goalCounts = $state<Record<string, number>>({});
  loading = $state(false);
  error = $state<string | null>(null);

  async loadHabits(filter: HabitFilter = {}): Promise<void> {
    this.loading = true;
    this.error = null;
    try {
      const [page, streaks] = await Promise.all([
        habitService.list({ pageSize: 50, ...filter }),
        habitService.streaks(),
      ]);
      this.habits = page.items;
      this.total = page.total;
      this.streaks = Object.fromEntries(streaks.map((s) => [s.habitId, s]));
    } catch (err) {
      this.error = toApiError(err).message;
    } finally {
      this.loading = false;
    }
  }

  async loadGoals(): Promise<void> {
    try {
      const page = await habitService.listGoals(1, 50);
      this.goals = page.items;
      // The API has no goal progress, so count the completions inside each goal's dates.
      const counts = await Promise.all(
        page.items.map((g) =>
          habitService
            .listActivity({
              from: g.startDate,
              to: g.endDate,
              activityType: g.activityType ?? undefined,
              pageSize: 1,
            })
            .then((p) => [g.id, p.total] as const),
        ),
      );
      this.goalCounts = Object.fromEntries(counts);
    } catch (err) {
      this.error = toApiError(err).message;
    }
  }

  async createHabit(input: NewHabit): Promise<Habit> {
    const habit = await habitService.create(input);
    this.habits = [habit, ...this.habits];
    this.total += 1;
    return habit;
  }

  async updateHabit(
    id: string,
    patch: Partial<Pick<Habit, 'title' | 'description' | 'activityType' | 'isActive'>>,
  ): Promise<Habit> {
    const habit = await habitService.update(id, patch);
    this.habits = this.habits.map((h) => (h.id === id ? habit : h));
    return habit;
  }

  async removeHabit(id: string): Promise<void> {
    await habitService.remove(id);
    this.habits = this.habits.filter((h) => h.id !== id);
    this.total = Math.max(0, this.total - 1);
    delete this.streaks[id];
  }

  /** Records "done" for the user's local day and updates the streak. */
  async complete(habitId: string): Promise<CompletionResult> {
    const result = await habitService.complete(habitId, toDay());
    this.streaks[habitId] = result.streak;
    if (!result.duplicate) {
      // Goals that cover this completion move forward by one.
      for (const g of this.goals) {
        const covers = g.startDate <= result.activity.completedOn && result.activity.completedOn <= g.endDate;
        if (covers && (g.activityType === null || g.activityType === result.activity.activityType)) {
          this.goalCounts[g.id] = (this.goalCounts[g.id] ?? 0) + 1;
        }
      }
    }
    return result;
  }

  async createGoal(input: NewGoal): Promise<Goal> {
    const goal = await habitService.createGoal(input);
    this.goals = [goal, ...this.goals];
    await this.#countFor(goal);
    return goal;
  }

  async updateGoal(id: string, patch: Partial<NewGoal>): Promise<Goal> {
    const goal = await habitService.updateGoal(id, patch);
    this.goals = this.goals.map((g) => (g.id === id ? goal : g));
    await this.#countFor(goal);
    return goal;
  }

  async removeGoal(id: string): Promise<void> {
    await habitService.removeGoal(id);
    this.goals = this.goals.filter((g) => g.id !== id);
    delete this.goalCounts[id];
  }

  async #countFor(goal: Goal): Promise<void> {
    const p = await habitService.listActivity({
      from: goal.startDate,
      to: goal.endDate,
      activityType: goal.activityType ?? undefined,
      pageSize: 1,
    });
    this.goalCounts[goal.id] = p.total;
  }

  reset(): void {
    this.habits = [];
    this.total = 0;
    this.streaks = {};
    this.goals = [];
    this.goalCounts = {};
    this.error = null;
  }
}

export const habits = new HabitsStore();
