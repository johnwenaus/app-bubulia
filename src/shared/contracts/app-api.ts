export const IMESSAGE_READ_RANGES = [
  'past-24-hours',
  'past-week',
  'past-month',
] as const;

export const MESSAGE_SEARCH_FEEDBACK_VOTES = ['up', 'down', 'neutral'] as const;
export const MAX_MESSAGE_SEARCH_QUERY_LENGTH = 2_000;
export const MAX_CLAUDE_API_KEY_LENGTH = 4_096;

export type IMessageReadRange = (typeof IMESSAGE_READ_RANGES)[number];
export type IMessageSearchFeedbackVote =
  (typeof MESSAGE_SEARCH_FEEDBACK_VOTES)[number];

export interface IClaudeApiKeyStatus {
  configured: boolean;
  encryptionAvailable: boolean;
}

export function isIMessageReadRange(value: unknown): value is IMessageReadRange {
  return IMESSAGE_READ_RANGES.some((range) => range === value);
}

export function isMessageSearchQuery(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= MAX_MESSAGE_SEARCH_QUERY_LENGTH &&
    value.trim().length > 0
  );
}

export function isClaudeApiKey(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= MAX_CLAUDE_API_KEY_LENGTH
  );
}

export function isMessageSearchFeedbackVote(
  value: unknown,
): value is IMessageSearchFeedbackVote {
  return MESSAGE_SEARCH_FEEDBACK_VOTES.some((vote) => vote === value);
}

export function isMessageSearchChunkId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= 512
  );
}

export interface AppApi {
  getAppVersion: () => Promise<string>;
  getClaudeApiKeyStatus: () => Promise<IClaudeApiKeyStatus>;
  saveClaudeApiKey: (apiKey: string) => Promise<void>;
  deleteClaudeApiKey: () => Promise<void>;
  readMessages: (range: IMessageReadRange) => Promise<IMessageReadResult>;
  readAllMessages: () => Promise<IMessageFullHistoryReadResult>;
  onFullHistoryProgress: (
    listener: (progress: IMessageFullHistoryProgress) => void,
  ) => () => void;
  searchMessages: (query: string) => Promise<IMessageSearchResult>;
  answerWithClaude: (
    query: string,
    consentToSend: boolean,
  ) => Promise<IMessageAnswerResult>;
  voteOnMessageSearchResult: (
    query: string,
    chunkId: string,
    vote: IMessageSearchFeedbackVote,
  ) => Promise<void>;
}

export interface IMessageFullHistoryProgress {
  processedCount: number;
  totalCount: number;
}

export interface IMessageFullHistoryReadResult {
  status: IMessageReadResult['status'];
  processedCount: number;
  totalCount: number;
  contactNamesWarning?: string;
  error?: string;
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

export interface IRetrievedMessageChunk {
  chunkId: string;
  sourceId: string;
  chunkIndex: number;
  text: string;
  contactName: string | null;
  messageDateMs: number | null;
  feedback: IMessageSearchFeedbackVote | null;
}

export interface IMessageSearchResult {
  chunks: IRetrievedMessageChunk[];
}

export interface IMessageAnswerResult extends IMessageSearchResult {
  answer: string;
}

export function isClaudeDataConsent(value: unknown): value is true {
  return value === true;
}
