import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ClaudeApiKeyStore,
  type SecureStorage,
} from './claude-api-key-store';

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true }),
    ),
  );
});

async function createStore(storage: SecureStorage) {
  const directory = await mkdtemp(join(tmpdir(), 'bubulia-api-key-'));
  temporaryDirectories.push(directory);
  const filePath = join(directory, 'claude-api-key.enc');
  return { store: new ClaudeApiKeyStore(filePath, storage), filePath };
}

function createTestStorage(encryptionAvailable = true): SecureStorage {
  return {
    isEncryptionAvailable: () => encryptionAvailable,
    encryptString: (value) => Buffer.from(`encrypted:${value}`),
    decryptString: (value) =>
      value.toString().replace(/^encrypted:/, ''),
  };
}

describe('ClaudeApiKeyStore', () => {
  it('persists the encrypted key across store instances', async () => {
    const storage = createTestStorage();
    const { store, filePath } = await createStore(storage);

    expect(await store.getStatus()).toEqual({
      configured: false,
      encryptionAvailable: true,
    });

    await store.save('  test-api-key  ');

    expect(await readFile(filePath, 'utf8')).toBe('encrypted:test-api-key');
    const restartedStore = new ClaudeApiKeyStore(filePath, storage);
    expect(await restartedStore.getApiKey()).toBe('test-api-key');
    expect(await store.getStatus()).toEqual({
      configured: true,
      encryptionAvailable: true,
    });
  });

  it('deletes the saved key and treats repeated deletion as success', async () => {
    const { store } = await createStore(createTestStorage());
    await store.save('test-api-key');

    await store.delete();
    await store.delete();

    expect(await store.getApiKey()).toBeNull();
    expect((await store.getStatus()).configured).toBe(false);
  });

  it('does not save or read a key when secure storage is unavailable', async () => {
    const { store } = await createStore(createTestStorage(false));

    await expect(store.save('test-api-key')).rejects.toThrow(
      'Secure storage is unavailable.',
    );
    await expect(store.getApiKey()).rejects.toThrow(
      'Secure storage is unavailable.',
    );
  });
});
