export interface AppApi {
  getAppVersion: () => Promise<string>;
}
