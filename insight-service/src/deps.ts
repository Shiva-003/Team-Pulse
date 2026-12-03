import { createDynamoStore } from './store/dynamo.store';
import type { AggregateStore } from './store/types';

// tests use the in-memory store
export const deps: { store: AggregateStore; now: () => Date } = {
  store: createDynamoStore(),
  now: () => new Date(),
};
