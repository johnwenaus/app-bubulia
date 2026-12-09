import { chmod, mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { IClaudeApiKeyStatus } from '../../shared/contracts/app-api';

export interface SecureStorage {
  isEncryptionAvailable(): boolean;
  encryptString(value: string): Buffer;
  decryptString(value: Buffer): string;
}

export class ClaudeApiKeyStore {
  constructor(
    private readonly filePath: string,
    private readonly secureStorage: SecureStorage,
  ) {}

  async getStatus(): Promise<IClaudeApiKeyStatus> {
    let configured = false;
    try {
      await readFile(this.filePath);
      configured = true;
    } catch (error) {
      if (!isFileNotFound(error)) {
        throw error;
      }
    }

    return {
      configured,
      encryptionAvailable: this.secureStorage.isEncryptionAvailable(),
    };
  }

  async save(apiKey: string): Promise<void> {
    this.assertEncryptionAvailable();
    const encryptedKey = this.secureStorage.encryptString(apiKey.trim());
    await mkdir(dirname(this.filePath), { recursive: true, mode: 0o700 });
    await writeFile(this.filePath, encryptedKey, { mode: 0o600 });
    await chmod(this.filePath, 0o600);
  }

  async getApiKey(): Promise<string | null> {
    this.assertEncryptionAvailable();
    let encryptedKey: Buffer;
    try {
      encryptedKey = await readFile(this.filePath);
    } catch (error) {
      if (isFileNotFound(error)) {
        return null;
      }
      throw error;
    }

    return this.secureStorage.decryptString(encryptedKey);
  }

  async delete(): Promise<void> {
    try {
      await unlink(this.filePath);
    } catch (error) {
      if (!isFileNotFound(error)) {
        throw error;
      }
    }
  }

  private assertEncryptionAvailable(): void {
    if (!this.secureStorage.isEncryptionAvailable()) {
      throw new Error(
        'Secure storage is unavailable. The Claude API key was not saved.',
      );
    }
  }
}

function isFileNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ENOENT'
  );
}
