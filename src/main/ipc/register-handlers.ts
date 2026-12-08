import { app, ipcMain } from 'electron';
import { IPC_CHANNELS } from '../../shared/ipc-channels';
import { readRecentMessages } from '../messages/imessage-reader';

export function registerIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.getAppVersion, () => app.getVersion());
  ipcMain.handle(
    IPC_CHANNELS.readRecentMessages,
    (_event, limit?: unknown) => readRecentMessages(typeof limit === 'number' ? limit : 25),
  );
}
