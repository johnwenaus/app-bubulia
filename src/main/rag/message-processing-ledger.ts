import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type SQLOutputValue } from 'node:sqlite';
import type { IMessagePreview } from '../../shared/contracts/app-api';
import type { MessageChunk } from './message-chunker';

export interface MessageProcessingRecord {
  sourceId: string;
  contentHash: string;
  messageDateMs: number | null;
  status: 'pending' | 'processed';
  firstSeenAtMs: number;
  lastSeenAtMs: number;
  chunkedAtMs: number | null;
  embeddedAtMs: number | null;
  vectorStoredAtMs: number | null;
  processedAtMs: number | null;
}

export interface MessageChunkRecord {
  chunkId: string;
  sourceId: string;
  chunkIndex: number;
  contentHash: string;
  text: string;
  createdAtMs: number;
}

function toProcessingRecord(
  row: Record<string, SQLOutputValue> | undefined,
): MessageProcessingRecord | undefined {
  if (!row) {
    return undefined;
  }
  if (
    typeof row.sourceId !== 'string' ||
    typeof row.contentHash !== 'string' ||
    (row.messageDateMs !== null && typeof row.messageDateMs !== 'number') ||
    (row.status !== 'pending' && row.status !== 'processed') ||
    typeof row.firstSeenAtMs !== 'number' ||
    typeof row.lastSeenAtMs !== 'number' ||
    (row.chunkedAtMs !== null && typeof row.chunkedAtMs !== 'number') ||
    (row.embeddedAtMs !== null && typeof row.embeddedAtMs !== 'number') ||
    (row.vectorStoredAtMs !== null &&
      typeof row.vectorStoredAtMs !== 'number') ||
    (row.processedAtMs !== null && typeof row.processedAtMs !== 'number')
  ) {
    throw new Error('Unexpected row format in the message processing ledger.');
  }

  return {
    sourceId: row.sourceId,
    contentHash: row.contentHash,
    messageDateMs: row.messageDateMs,
    status: row.status,
    firstSeenAtMs: row.firstSeenAtMs,
    lastSeenAtMs: row.lastSeenAtMs,
    chunkedAtMs: row.chunkedAtMs,
    embeddedAtMs: row.embeddedAtMs,
    vectorStoredAtMs: row.vectorStoredAtMs,
    processedAtMs: row.processedAtMs,
  };
}

function toMessageChunkRecord(
  row: Record<string, SQLOutputValue>,
): MessageChunkRecord {
  if (
    typeof row.chunkId !== 'string' ||
    typeof row.sourceId !== 'string' ||
    typeof row.chunkIndex !== 'number' ||
    typeof row.contentHash !== 'string' ||
    typeof row.text !== 'string' ||
    typeof row.createdAtMs !== 'number'
  ) {
    throw new Error('Unexpected row format in the message chunks table.');
  }

  return {
    chunkId: row.chunkId,
    sourceId: row.sourceId,
    chunkIndex: row.chunkIndex,
    contentHash: row.contentHash,
    text: row.text,
    createdAtMs: row.createdAtMs,
  };
}

function getMessageContentHash(message: IMessagePreview): string {
  const fingerprint = JSON.stringify([
    message.text,
    message.isFromMe,
    message.appleDate,
    message.handle,
    message.conversationId,
  ]);
  return createHash('sha256').update(fingerprint).digest('hex');
}

export class MessageProcessingLedger {
  private readonly database: DatabaseSync;

  constructor(databasePath: string) {
    if (databasePath !== ':memory:') {
      mkdirSync(dirname(databasePath), { recursive: true });
    }

    this.database = new DatabaseSync(databasePath);
    this.database.exec(`
      CREATE TABLE IF NOT EXISTS message_processing_ledger (
        source_id TEXT PRIMARY KEY NOT NULL,
        content_hash TEXT NOT NULL,
        message_date_ms INTEGER,
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending', 'processed')),
        first_seen_at_ms INTEGER NOT NULL,
        last_seen_at_ms INTEGER NOT NULL,
        chunked_at_ms INTEGER,
        embedded_at_ms INTEGER,
        vector_stored_at_ms INTEGER,
        processed_at_ms INTEGER
      );
      CREATE INDEX IF NOT EXISTS message_processing_ledger_status_idx
        ON message_processing_ledger(status);
      CREATE TABLE IF NOT EXISTS message_chunks (
        chunk_id TEXT PRIMARY KEY NOT NULL,
        source_id TEXT NOT NULL,
        chunk_index INTEGER NOT NULL,
        content_hash TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL,
        UNIQUE (source_id, content_hash, chunk_index)
      );
      CREATE INDEX IF NOT EXISTS message_chunks_source_id_idx
        ON message_chunks(source_id);
    `);

    this.ensureColumn('chunked_at_ms');
    this.ensureColumn('embedded_at_ms');
    this.ensureColumn('vector_stored_at_ms');
  }

  recordAndChunkMessages(
    messages: IMessagePreview[],
    chunks: MessageChunk[],
    seenAtMs = Date.now(),
  ): void {
    this.inTransaction(() => {
      this.recordMessagesInTransaction(messages, seenAtMs);
      this.storeUnchunkedChunksInTransaction(messages, chunks, seenAtMs);
    });
  }

  getMessagesNeedingChunking(messages: IMessagePreview[]): IMessagePreview[] {
    return messages.filter((message) => {
      const record = this.getRecord(message.sourceId);
      return (
        !record ||
        record.contentHash !== getMessageContentHash(message) ||
        (record.status === 'pending' && record.chunkedAtMs === null)
      );
    });
  }

  private recordMessagesInTransaction(
    messages: IMessagePreview[],
    seenAtMs: number,
  ): void {
    const existingHashStatement = this.database.prepare(`
      SELECT content_hash FROM message_processing_ledger WHERE source_id = ?;
    `);
    const deleteChunksStatement = this.database.prepare(`
      DELETE FROM message_chunks WHERE source_id = ?;
    `);
    const statement = this.database.prepare(`
      INSERT INTO message_processing_ledger (
        source_id,
        content_hash,
        message_date_ms,
        status,
        first_seen_at_ms,
        last_seen_at_ms
      ) VALUES (?, ?, ?, 'pending', ?, ?)
      ON CONFLICT(source_id) DO UPDATE SET
        status = CASE
          WHEN message_processing_ledger.content_hash != excluded.content_hash
          THEN 'pending'
          ELSE message_processing_ledger.status
        END,
        chunked_at_ms = CASE
          WHEN message_processing_ledger.content_hash != excluded.content_hash
          THEN NULL
          ELSE message_processing_ledger.chunked_at_ms
        END,
        embedded_at_ms = CASE
          WHEN message_processing_ledger.content_hash != excluded.content_hash
          THEN NULL
          ELSE message_processing_ledger.embedded_at_ms
        END,
        vector_stored_at_ms = CASE
          WHEN message_processing_ledger.content_hash != excluded.content_hash
          THEN NULL
          ELSE message_processing_ledger.vector_stored_at_ms
        END,
        processed_at_ms = CASE
          WHEN message_processing_ledger.content_hash != excluded.content_hash
          THEN NULL
          ELSE message_processing_ledger.processed_at_ms
        END,
        content_hash = excluded.content_hash,
        message_date_ms = excluded.message_date_ms,
        last_seen_at_ms = excluded.last_seen_at_ms;
    `);

    for (const message of messages) {
      const contentHash = getMessageContentHash(message);
      const existingHash = existingHashStatement.get(message.sourceId)
        ?.content_hash;
      if (typeof existingHash === 'string' && existingHash !== contentHash) {
        deleteChunksStatement.run(message.sourceId);
      }
      statement.run(
        message.sourceId,
        contentHash,
        message.appleDate,
        seenAtMs,
        seenAtMs,
      );
    }
  }

  private storeUnchunkedChunksInTransaction(
    messages: IMessagePreview[],
    chunks: MessageChunk[],
    chunkedAtMs: number,
  ): void {
    const insertChunkStatement = this.database.prepare(`
      INSERT INTO message_chunks (
        chunk_id, source_id, chunk_index, content_hash, text, created_at_ms
      ) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(chunk_id) DO NOTHING;
    `);
    const markChunkedStatement = this.database.prepare(`
      UPDATE message_processing_ledger
      SET chunked_at_ms = ?
      WHERE source_id = ? AND content_hash = ?
        AND status = 'pending' AND chunked_at_ms IS NULL;
    `);

    for (const message of messages) {
      const record = this.getRecord(message.sourceId);
      if (
        !record ||
        record.status !== 'pending' ||
        record.chunkedAtMs !== null
      ) {
        continue;
      }

      const sourceChunks = chunks.filter(
        (chunk) => chunk.sourceId === message.sourceId,
      );
      if (sourceChunks.length === 0) {
        throw new Error(
          `Chunking produced no chunks for message ${message.sourceId}.`,
        );
      }

      for (const chunk of sourceChunks) {
        const chunkId = `${message.sourceId}:${record.contentHash}:${chunk.chunkIndex}`;
        insertChunkStatement.run(
          chunkId,
          message.sourceId,
          chunk.chunkIndex,
          record.contentHash,
          chunk.text,
          chunkedAtMs,
        );
      }
      markChunkedStatement.run(
        chunkedAtMs,
        message.sourceId,
        record.contentHash,
      );
    }
  }

  getUnchunkedSourceIds(): string[] {
    return this.database
      .prepare(`
        SELECT source_id
        FROM message_processing_ledger
        WHERE status = 'pending' AND chunked_at_ms IS NULL
        ORDER BY message_date_ms ASC;
      `)
      .all()
      .map((row) => {
        if (typeof row.source_id !== 'string') {
          throw new Error('Unexpected source ID in the message processing ledger.');
        }
        return row.source_id;
      });
  }

  getMessageChunks(sourceId: string): MessageChunkRecord[] {
    return this.database
      .prepare(`
        SELECT
          chunk_id AS chunkId,
          source_id AS sourceId,
          chunk_index AS chunkIndex,
          content_hash AS contentHash,
          text,
          created_at_ms AS createdAtMs
        FROM message_chunks
        WHERE source_id = ?
        ORDER BY chunk_index ASC;
      `)
      .all(sourceId)
      .map(toMessageChunkRecord);
  }

  getPendingSourceIds(): string[] {
    return this.database
      .prepare(
        `SELECT source_id
         FROM message_processing_ledger
         WHERE status = 'pending'
         ORDER BY message_date_ms ASC;`,
      )
      .all()
      .map((row) => {
        if (typeof row.source_id !== 'string') {
          throw new Error('Unexpected source ID in the message processing ledger.');
        }
        return row.source_id;
      });
  }

  markProcessed(sourceId: string, expectedContentHash: string): boolean {
    const result = this.database
      .prepare(`
        UPDATE message_processing_ledger
        SET status = 'processed', processed_at_ms = ?
        WHERE source_id = ? AND content_hash = ? AND status = 'pending'
          AND chunked_at_ms IS NOT NULL
          AND embedded_at_ms IS NOT NULL
          AND vector_stored_at_ms IS NOT NULL;
      `)
      .run(Date.now(), sourceId, expectedContentHash);
    return Number(result.changes) === 1;
  }

  getRecord(sourceId: string): MessageProcessingRecord | undefined {
    const row = this.database
      .prepare(`
        SELECT
          source_id AS sourceId,
          content_hash AS contentHash,
          message_date_ms AS messageDateMs,
          status,
          first_seen_at_ms AS firstSeenAtMs,
          last_seen_at_ms AS lastSeenAtMs,
          chunked_at_ms AS chunkedAtMs,
          embedded_at_ms AS embeddedAtMs,
          vector_stored_at_ms AS vectorStoredAtMs,
          processed_at_ms AS processedAtMs
        FROM message_processing_ledger
        WHERE source_id = ?;
      `)
      .get(sourceId);
    return toProcessingRecord(row);
  }

  close(): void {
    this.database.close();
  }

  private ensureColumn(columnName: string): void {
    const columns = this.database
      .prepare('PRAGMA table_info(message_processing_ledger);')
      .all()
      .map((row) => row.name);
    if (!columns.includes(columnName)) {
      this.database.exec(
        `ALTER TABLE message_processing_ledger ADD COLUMN ${columnName} INTEGER;`,
      );
    }
  }

  private inTransaction(work: () => void): void {
    this.database.exec('BEGIN IMMEDIATE;');
    try {
      work();
      this.database.exec('COMMIT;');
    } catch (error) {
      this.database.exec('ROLLBACK;');
      throw error;
    }
  }
}
