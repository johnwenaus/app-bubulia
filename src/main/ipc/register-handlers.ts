import { app, ipcMain } from 'electron';
import {
  type IMessageReadResult,
  isClaudeApiKey,
  isMessageAnswerRequestId,
  isIMessageReadRange,
  isMessageChatHistory,
  isMessageSearchChunkId,
  isMessageSearchFeedbackVote,
  isMessageSearchQuery,
} from '../../shared/contracts/app-api';
import { IPC_CHANNELS } from '../../shared/ipc-channels';
import {
  readAllMessagesInBatches,
  readMessagesFromRange,
} from '../messages/imessage-reader';
import { RagIngestionService } from '../rag/rag-ingestion';
import { RagRetrievalService } from '../rag/rag-retrieval';
import { RagAnswerService } from '../rag/rag-answer';
import type { ClaudeApiKeyStore } from '../settings/claude-api-key-store';

export function registerIpcHandlers(
  ragIngestion: RagIngestionService,
  ragRetrieval: RagRetrievalService,
  claudeApiKeyStore: ClaudeApiKeyStore,
  ragAnswer: RagAnswerService,
): void {
  ipcMain.handle(IPC_CHANNELS.getAppVersion, () => app.getVersion());
  ipcMain.handle(IPC_CHANNELS.getClaudeApiKeyStatus, () =>
    claudeApiKeyStore.getStatus(),
  );
  ipcMain.handle(
    IPC_CHANNELS.saveClaudeApiKey,
    (_event, apiKey: unknown) => {
      if (!isClaudeApiKey(apiKey)) {
        throw new TypeError('Enter a Claude API key of 4,096 characters or fewer.');
      }

      return claudeApiKeyStore.save(apiKey);
    },
  );
  ipcMain.handle(IPC_CHANNELS.deleteClaudeApiKey, () =>
    claudeApiKeyStore.delete(),
  );
  ipcMain.handle(IPC_CHANNELS.readMessages, (_event, range: unknown) => {
    if (!isIMessageReadRange(range)) {
      throw new TypeError('Invalid iMessage read range.');
    }

    return ragIngestion.ingest(() => readMessagesFromRange(range));
  });
  ipcMain.handle(IPC_CHANNELS.readAllMessages, async (event) =>
    readAllMessagesInBatches(async (messages, progress) => {
      const readResult: IMessageReadResult = {
        status: 'connected',
        messages,
      };
      await ragIngestion.ingest(() => Promise.resolve(readResult));
      if (!event.sender.isDestroyed()) {
        event.sender.send(IPC_CHANNELS.fullHistoryProgress, progress);
      }
    }),
  );
  ipcMain.handle(IPC_CHANNELS.searchMessages, (_event, query: unknown) => {
    if (!isMessageSearchQuery(query)) {
      throw new TypeError('Enter a question of 2,000 characters or fewer.');
    }

    return ragRetrieval.search(query);
  });
  ipcMain.handle(
    IPC_CHANNELS.answerWithClaude,
    (event, query: unknown, history: unknown, requestId: unknown) => {
      if (!isMessageSearchQuery(query)) {
        throw new TypeError('Enter a question of 2,000 characters or fewer.');
      }
      if (!isMessageChatHistory(history)) {
        throw new TypeError(
          'Invalid message search conversation history.',
        );
      }
      if (!isMessageAnswerRequestId(requestId)) {
        throw new TypeError('Invalid message answer request ID.');
      }

      return ragAnswer.answer(query, history, (text) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send(IPC_CHANNELS.claudeAnswerToken, {
            requestId,
            text,
          });
        }
      });
    },
  );
  ipcMain.handle(
    IPC_CHANNELS.voteOnMessageSearchResult,
    (_event, query: unknown, chunkId: unknown, vote: unknown) => {
      if (!isMessageSearchQuery(query)) {
        throw new TypeError('Enter a question of 2,000 characters or fewer.');
      }
      if (!isMessageSearchChunkId(chunkId)) {
        throw new TypeError('Invalid message search result.');
      }
      if (!isMessageSearchFeedbackVote(vote)) {
        throw new TypeError('Invalid message search feedback vote.');
      }

      ragRetrieval.vote(query, chunkId, vote);
    },
  );
}
