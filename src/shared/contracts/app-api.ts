export const IMESSAGE_READ_RANGES = [
  'past-24-hours',
  'past-week',
  'past-month',
] as const;

export type IMessageReadRange = (typeof IMESSAGE_READ_RANGES)[number];

export function isIMessageReadRange(value: unknown): value is IMessageReadRange {
  return IMESSAGE_READ_RANGES.some((range) => range === value);
}

export interface AppApi {
  getAppVersion: () => Promise<string>;
  readMessages: (range: IMessageReadRange) => Promise<IMessageReadResult>;
}

export interface IMessagePreview {
  id: number;
  sourceId: string;
  text: string | null;
  isFromMe: boolean;
  appleDate: number | null;
  handle: string | null;
  contactName: string | null;
  chatName: string | null;
  conversationId: string | null;
}

export interface IMessageReadResult {
  status: 'connected' | 'permission_denied' | 'not_found' | 'unavailable';
  messages: IMessagePreview[];
  contactNamesWarning?: string;
  error?: string;
}
