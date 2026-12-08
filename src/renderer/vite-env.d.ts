import type { AppApi } from '../shared/contracts/app-api';

declare global {
  interface Window {
    appBubulia: AppApi;
  }
}

export {};
