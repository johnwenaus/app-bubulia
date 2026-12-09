import { app, BrowserWindow, safeStorage } from 'electron';
import { join } from 'node:path';
import { registerIpcHandlers } from './ipc/register-handlers';
import {
  readMessagesFromPast24Hours,
  readMessagesFromRange,
} from './messages/imessage-reader';
import { startIMessageScheduler } from './messages/imessage-scheduler';
import { RagIngestionService } from './rag/rag-ingestion';
import { MessageProcessingLedger } from './rag/message-processing-ledger';
import { createLocalMessageEmbedder } from './rag/message-embedder';
import { createLanceDbMessageStore } from './rag/lancedb-message-store';
import { RagRetrievalService } from './rag/rag-retrieval';
import { RagAnswerService } from './rag/rag-answer';
import { ClaudeApiKeyStore } from './settings/claude-api-key-store';
import { createMainWindow } from './windows/create-main-window';

function openMainWindow(): void {
  createMainWindow();
}

void app
  .whenReady()
  .then(async () => {
    const ledger = new MessageProcessingLedger(
      join(app.getPath('userData'), 'message-processing.sqlite'),
    );
    const vectorStore = await createLanceDbMessageStore(
      join(app.getPath('userData'), 'lancedb'),
    );
    const embedder = createLocalMessageEmbedder(
      join(app.getPath('userData'), 'models'),
    );
    const ragIngestion = new RagIngestionService(
      ledger,
      embedder,
      vectorStore,
    );
    const ragRetrieval = new RagRetrievalService(
      embedder,
      vectorStore,
      ledger,
      (range) =>
        ragIngestion.ingest(() => readMessagesFromRange(range)),
    );
    const claudeApiKeyStore = new ClaudeApiKeyStore(
      join(app.getPath('userData'), 'claude-api-key.enc'),
      safeStorage,
    );
    const ragAnswer = new RagAnswerService(ragRetrieval, claudeApiKeyStore);
    registerIpcHandlers(
      ragIngestion,
      ragRetrieval,
      claudeApiKeyStore,
      ragAnswer,
    );
    openMainWindow();
    const stopIMessageScheduler = startIMessageScheduler(() =>
      ragIngestion.ingest(readMessagesFromPast24Hours),
    );
    app.once('before-quit', () => {
      stopIMessageScheduler();
      ledger.close();
      vectorStore.close?.();
    });

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        openMainWindow();
      }
    });
  })
  .catch((error: unknown) => {
    console.error('App Bubulia failed to start.', error);
    app.quit();
  });

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
