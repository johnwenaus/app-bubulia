export const IPC_CHANNELS = {
  getAppVersion: 'app:get-version',
  getClaudeApiKeyStatus: 'settings:claude-api-key-status',
  saveClaudeApiKey: 'settings:save-claude-api-key',
  deleteClaudeApiKey: 'settings:delete-claude-api-key',
  readMessages: 'messages:read',
  readAllMessages: 'messages:read-all-history',
  fullHistoryProgress: 'messages:read-all-history:progress',
  searchMessages: 'messages:search',
  answerWithClaude: 'messages:answer-with-claude',
  claudeAnswerToken: 'messages:answer-with-claude:token',
  voteOnMessageSearchResult: 'messages:search:vote',
} as const;
