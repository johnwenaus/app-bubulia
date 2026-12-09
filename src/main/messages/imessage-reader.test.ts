import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  appleDateToUnixMilliseconds,
  getIMessageSourceId,
  getIMessageReadCutoffs,
  readAllMessagesInBatches,
} from './imessage-reader';

vi.mock('./contact-names', () => ({
  normalizeContactIdentifier: (identifier: string) => identifier,
  readContactNames: vi.fn(async () => ({
    names: new Map(),
    warning: undefined,
  })),
}));

const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe('getIMessageReadCutoffs', () => {
  const now = 1_800_000_000_000;

  it.each([
    ['past-24-hours', 24],
    ['past-week', 24 * 7],
    ['past-month', 24 * 30],
  ] as const)('uses the rolling %s range', (range, hours) => {
    const cutoffs = getIMessageReadCutoffs(range, now);

    expect(cutoffs.cutoffAppleMilliseconds).toBe(
      now - hours * 60 * 60 * 1000 - 978_307_200_000,
    );
    expect(cutoffs.cutoffAppleSeconds).toBe(
      Math.ceil(cutoffs.cutoffAppleMilliseconds / 1000),
    );
    expect(cutoffs.cutoffAppleNanoseconds).toBe(
      BigInt(cutoffs.cutoffAppleMilliseconds) * 1_000_000n,
    );
  });
});

describe('appleDateToUnixMilliseconds', () => {
  it('converts iMessage seconds to Unix milliseconds', () => {
    expect(appleDateToUnixMilliseconds(0)).toBe(978307200000);
  });

  it('converts nanosecond iMessage dates', () => {
    expect(appleDateToUnixMilliseconds(788000000000000000)).toBe(1766307200000);
  });

  it('converts large nanosecond timestamps without losing milliseconds', () => {
    expect(appleDateToUnixMilliseconds(818407189401000064n)).toBe(
      1796714389401,
    );
  });

  it('returns null for missing dates', () => {
    expect(appleDateToUnixMilliseconds(null)).toBeNull();
  });
});

describe('getIMessageSourceId', () => {
  it('creates a stable, namespaced ID from a Messages database row ID', () => {
    expect(getIMessageSourceId(123n)).toBe('imessage:123');
    expect(getIMessageSourceId(123)).toBe('imessage:123');
  });
});

describe('readAllMessagesInBatches', () => {
  it('reads every message in ordered pages and reports progress per batch', async () => {
    const temporaryDirectory = mkdtempSync(
      join(tmpdir(), 'bubulia-full-history-'),
    );
    temporaryDirectories.push(temporaryDirectory);
    const databasePath = join(temporaryDirectory, 'chat.sqlite');
    const database = new DatabaseSync(databasePath);
    database.exec(`
      CREATE TABLE message (
        ROWID INTEGER PRIMARY KEY,
        text TEXT,
        is_from_me INTEGER,
        date INTEGER,
        handle_id INTEGER
      );
      CREATE TABLE handle (ROWID INTEGER PRIMARY KEY, id TEXT);
      CREATE TABLE chat (
        ROWID INTEGER PRIMARY KEY,
        display_name TEXT,
        chat_identifier TEXT
      );
      CREATE TABLE chat_message_join (message_id INTEGER, chat_id INTEGER);
      INSERT INTO handle (ROWID, id) VALUES (1, '+15551234567');
    `);
    const insertMessage = database.prepare(
      'INSERT INTO message (ROWID, text, is_from_me, date, handle_id) VALUES (?, ?, 0, ?, 1);',
    );
    for (let id = 1; id <= 1_003; id += 1) {
      insertMessage.run(id, `Message ${id}`, id);
    }
    database.close();

    const batchSizes: number[] = [];
    const progressCounts: number[] = [];
    const result = await readAllMessagesInBatches(
      async (messages, progress) => {
        batchSizes.push(messages.length);
        progressCounts.push(progress.processedCount);
      },
      databasePath,
    );

    if (result.status !== 'connected') {
      throw new Error(result.error);
    }
    expect(batchSizes).toEqual([250, 250, 250, 250, 3]);
    expect(progressCounts).toEqual([250, 500, 750, 1_000, 1_003]);
    expect(result).toMatchObject({
      status: 'connected',
      processedCount: 1_003,
      totalCount: 1_003,
    });
  });
});
