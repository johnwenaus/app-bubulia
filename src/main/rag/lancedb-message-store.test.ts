import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from '@lancedb/lancedb';
import { afterEach, describe, expect, it } from 'vitest';
import { createLanceDbMessageStore } from './lancedb-message-store';

const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe('LanceDB message store', () => {
  it('upserts by chunk ID and removes superseded chunks for the same source', async () => {
    const temporaryDirectory = mkdtempSync(join(tmpdir(), 'bubulia-lancedb-'));
    temporaryDirectories.push(temporaryDirectory);
    const databasePath = join(temporaryDirectory, 'database');
    const store = await createLanceDbMessageStore(databasePath);

    expect(await store.hasMessageChunks()).toBe(false);
    await store.storeMessageChunks('imessage:123', [
      {
        chunkId: 'imessage:123:hash:0',
        sourceId: 'imessage:123',
        chunkIndex: 0,
        contentHash: 'hash',
        text: 'Old first chunk',
        vector: [0.1, 0.2],
        createdAtMs: 100,
      },
      {
        chunkId: 'imessage:123:hash:1',
        sourceId: 'imessage:123',
        chunkIndex: 1,
        contentHash: 'hash',
        text: 'Old second chunk',
        vector: [0.3, 0.4],
        createdAtMs: 100,
      },
    ]);

    expect(await store.hasMessageChunks()).toBe(true);
    await expect(
      store.searchMessageChunks([0.11, 0.19], 1),
    ).resolves.toEqual([
      {
        chunkId: 'imessage:123:hash:0',
        sourceId: 'imessage:123',
        chunkIndex: 0,
        text: 'Old first chunk',
        contactName: null,
        messageDateMs: null,
        feedback: null,
      },
    ]);

    await store.storeMessageChunks('imessage:123', [
      {
        chunkId: 'imessage:123:new-hash:0',
        sourceId: 'imessage:123',
        chunkIndex: 0,
        contentHash: 'new-hash',
        text: 'Updated chunk',
        vector: [0.5, 0.6],
        createdAtMs: 200,
      },
    ]);
    await store.storeMessageChunks('imessage:123', [
      {
        chunkId: 'imessage:123:new-hash:0',
        sourceId: 'imessage:123',
        chunkIndex: 0,
        contentHash: 'new-hash',
        text: 'Updated chunk after retry',
        vector: [0.5, 0.6],
        createdAtMs: 200,
      },
    ]);

    const connection = await connect(databasePath);
    try {
      const table = await connection.openTable('message_chunks');
      const rows = await table.query().toArray();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        chunk_id: 'imessage:123:new-hash:0',
        content_hash: 'new-hash',
        text: 'Updated chunk after retry',
      });
      expect(rows[0]?.vector.get(0)).toBeCloseTo(0.5);
      expect(rows[0]?.vector.get(1)).toBeCloseTo(0.6);
    } finally {
      connection.close();
    }

    await store.storeMessageChunks('imessage:456', [
      {
        chunkId: 'imessage:456:hash:0',
        sourceId: 'imessage:456',
        chunkIndex: 0,
        contentHash: 'hash',
        text: 'Different sender',
        vector: [0.9, 0.9],
        createdAtMs: 300,
      },
    ]);
    await expect(
      store.searchMessageChunks([0.9, 0.9], 10, ['imessage:123']),
    ).resolves.toEqual([
      {
        chunkId: 'imessage:123:new-hash:0',
        sourceId: 'imessage:123',
        chunkIndex: 0,
        text: 'Updated chunk after retry',
        contactName: null,
        messageDateMs: null,
        feedback: null,
      },
    ]);
    store.close?.();
  });
});
