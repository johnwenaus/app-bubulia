export const APP_SECTIONS = [
  { id: 'overview', label: 'Overview' },
  { id: 'messages', label: 'iMessage' },
  { id: 'calendar', label: 'Family calendar' },
  { id: 'search', label: 'Message search' },
] as const;

export type AppSection = (typeof APP_SECTIONS)[number]['id'];
