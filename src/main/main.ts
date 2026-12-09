import { app, BrowserWindow } from 'electron';
import { join } from 'node:path';
import { registerIpcHandlers } from './ipc/register-handlers';
import { readMessagesFromPast24Hours } from './messages/imessage-reader';
import { startIMessageScheduler } from './messages/imessage-scheduler';
import { RagIngestionService } from './rag/rag-ingestion';
import { MessageProcessingLedger } from './rag/message-processing-ledger';
import { createMainWindow } from './windows/create-main-window';

function openMainWindow(): void {
  createMainWindow();
}

void app
  .whenReady()
  .then(() => {
    const ledger = new MessageProcessingLedger(
      join(app.getPath('userData'), 'message-processing.sqlite'),
    );
    const ragIngestion = new RagIngestionService(ledger);
    registerIpcHandlers(ragIngestion);
    openMainWindow();
    const stopIMessageScheduler = startIMessageScheduler(() =>
      ragIngestion.ingest(readMessagesFromPast24Hours),
    );
    app.once('before-quit', () => {
      stopIMessageScheduler();
      ledger.close();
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
