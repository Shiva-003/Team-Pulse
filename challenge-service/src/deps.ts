import { createPublisher, type EventPublisher } from './events/publisher';

// tests replace these
export const deps: { publisher: EventPublisher; now: () => Date } = {
  publisher: createPublisher(),
  now: () => new Date(),
};
