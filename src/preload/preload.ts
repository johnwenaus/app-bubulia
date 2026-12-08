import { contextBridge, ipcRenderer } from 'electron';
import type { AppApi } from '../shared/contracts/app-api';
import { IPC_CHANNELS } from '../shared/ipc-channels';

const appApi: AppApi = {
  getAppVersion: () => ipcRenderer.invoke(IPC_CHANNELS.getAppVersion),
};

contextBridge.exposeInMainWorld('appBubulia', appApi);
