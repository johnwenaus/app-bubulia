import { describe, expect, it } from 'vitest';
import {
  loadSearchQuery,
  saveSearchQuery,
  type SearchQueryStorage,
} from './search-query-storage';

function createStorage(): SearchQueryStorage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

describe('saved message-search question', () => {
  it('restores a previously saved question after creating a new page state', () => {
    const storage = createStorage();
    saveSearchQuery(storage, 'When is dinner?');

    expect(loadSearchQuery(storage)).toBe('When is dinner?');
  });
});
