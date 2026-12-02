import { HttpHabitClient, type HabitClient } from './clients/habit.client';
import { createPublisher, type EventPublisher } from './events/publisher';

// tests replace these
export const deps: { habits: HabitClient; publisher: EventPublisher; now: () => Date } = {
  habits: new HttpHabitClient(),
  publisher: createPublisher(),
  now: () => new Date(),
};
