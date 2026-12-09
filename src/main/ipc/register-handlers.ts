import { app, ipcMain } from 'electron';
import {
  isIMessageReadRange,
} from '../../shared/contracts/app-api';
import { IPC_CHANNELS } from '../../shared/ipc-channels';
import { readMessagesFromRange } from '../messages/imessage-reader';
import { RagIngestionService } from '../rag/rag-ingestion';

export function registerIpcHandlers(
  ragIngestion: RagIngestionService,
): void {
  ipcMain.handle(IPC_CHANNELS.getAppVersion, () => app.getVersion());
  ipcMain.handle(IPC_CHANNELS.readMessages, (_event, range: unknown) => {
    if (!isIMessageReadRange(range)) {
      throw new TypeError('Invalid iMessage read range.');
    }

    return ragIngestion.ingest(() => readMessagesFromRange(range));
  });
}
