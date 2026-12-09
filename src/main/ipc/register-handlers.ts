import { app, ipcMain } from 'electron';
import { IPC_CHANNELS } from '../../shared/ipc-channels';
import { readMessagesFromPast24Hours } from '../messages/imessage-reader';
import { RagIngestionService } from '../rag/rag-ingestion';

export function registerIpcHandlers(
  ragIngestion: RagIngestionService,
): void {
  ipcMain.handle(IPC_CHANNELS.getAppVersion, () => app.getVersion());
  ipcMain.handle(
    IPC_CHANNELS.readPast24HoursMessages,
    () => ragIngestion.ingest(readMessagesFromPast24Hours),
  );
}
