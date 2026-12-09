export const SEARCH_QUERY_STORAGE_KEY =
  'app-bubulia:last-message-search-query';

export interface SearchQueryStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function loadSearchQuery(storage: SearchQueryStorage): string {
  return storage.getItem(SEARCH_QUERY_STORAGE_KEY) ?? '';
}

export function saveSearchQuery(
  storage: SearchQueryStorage,
  query: string,
): void {
  storage.setItem(SEARCH_QUERY_STORAGE_KEY, query);
}
