import { app, BrowserWindow } from 'electron';
import { registerIpcHandlers } from './ipc/register-handlers';
import { startIMessageScheduler } from './messages/imessage-scheduler';
import { createMainWindow } from './windows/create-main-window';

function openMainWindow(): void {
  createMainWindow();
}

void app
  .whenReady()
  .then(() => {
    registerIpcHandlers();
    openMainWindow();
    const stopIMessageScheduler = startIMessageScheduler();
    app.once('before-quit', stopIMessageScheduler);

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
