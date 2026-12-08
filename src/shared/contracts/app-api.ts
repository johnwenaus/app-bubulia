export interface AppApi {
  getAppVersion: () => Promise<string>;
  readRecentMessages: (limit?: number) => Promise<IMessageReadResult>;
}

export interface IMessagePreview {
  id: number;
  text: string | null;
  isFromMe: boolean;
  appleDate: number | null;
  handle: string | null;
  chatName: string | null;
  conversationId: string | null;
}

export interface IMessageReadResult {
  status: 'connected' | 'permission_denied' | 'not_found' | 'unavailable';
  messages: IMessagePreview[];
  error?: string;
}
