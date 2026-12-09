import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppApi,
  IMessageAnswerToken,
  IMessageFullHistoryProgress,
} from '../shared/contracts/app-api';
import { IPC_CHANNELS } from '../shared/ipc-channels';

const appApi: AppApi = {
  getAppVersion: () => ipcRenderer.invoke(IPC_CHANNELS.getAppVersion),
  getClaudeApiKeyStatus: () =>
    ipcRenderer.invoke(IPC_CHANNELS.getClaudeApiKeyStatus),
  saveClaudeApiKey: (apiKey) =>
    ipcRenderer.invoke(IPC_CHANNELS.saveClaudeApiKey, apiKey),
  deleteClaudeApiKey: () =>
    ipcRenderer.invoke(IPC_CHANNELS.deleteClaudeApiKey),
  readMessages: (range) =>
    ipcRenderer.invoke(IPC_CHANNELS.readMessages, range),
  readAllMessages: () => ipcRenderer.invoke(IPC_CHANNELS.readAllMessages),
  onFullHistoryProgress: (listener) => {
    const handleProgress = (
      _event: Electron.IpcRendererEvent,
      progress: IMessageFullHistoryProgress,
    ) => listener(progress);
    ipcRenderer.on(IPC_CHANNELS.fullHistoryProgress, handleProgress);
    return () =>
      ipcRenderer.removeListener(
        IPC_CHANNELS.fullHistoryProgress,
        handleProgress,
      );
  },
  searchMessages: (query) =>
    ipcRenderer.invoke(IPC_CHANNELS.searchMessages, query),
  answerWithClaude: (query, history, requestId) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.answerWithClaude,
      query,
      history,
      requestId,
    ),
  onClaudeAnswerToken: (listener) => {
    const handleToken = (
      _event: Electron.IpcRendererEvent,
      token: IMessageAnswerToken,
    ) => listener(token);
    ipcRenderer.on(IPC_CHANNELS.claudeAnswerToken, handleToken);
    return () =>
      ipcRenderer.removeListener(IPC_CHANNELS.claudeAnswerToken, handleToken);
  },
  voteOnMessageSearchResult: (query, chunkId, vote) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.voteOnMessageSearchResult,
      query,
      chunkId,
      vote,
    ),
};

contextBridge.exposeInMainWorld('appBubulia', appApi);
