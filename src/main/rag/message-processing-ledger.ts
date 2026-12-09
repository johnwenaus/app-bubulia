import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type SQLOutputValue } from 'node:sqlite';
import type {
  IMessagePreview,
  IMessageSearchFeedbackVote,
  IRetrievedMessageChunk,
} from '../../shared/contracts/app-api';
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

export interface MessageChunkEmbedding {
  chunkId: string;
  sourceId: string;
  contentHash: string;
  vector: number[];
}

export interface MessageChunkEmbeddingRecord extends MessageChunkEmbedding {
  chunkIndex: number;
  text: string;
  createdAtMs: number;
}

export interface MessageSearchFilters {
  afterMs?: number;
  beforeMs?: number;
  contactNames?: string[];
}

export interface MessageSearchSourceMetadata {
  contactName: string | null;
  messageDateMs: number | null;
}

export interface MessageKeywordSearchResult extends IRetrievedMessageChunk {
  keywordScore: number;
}

function getNormalizedSearchQueryHash(query: string): string {
  return createHash('sha256')
    .update(query.trim().toLowerCase())
    .digest('hex');
}

function escapeLikePattern(value: string): string {
  return `%${value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')}%`;
}

function getSearchFilterClause(
  filters: MessageSearchFilters,
): { clause: string; parameters: (string | number)[] } {
  const conditions: string[] = [];
  const parameters: (string | number)[] = [];

  if (filters.afterMs !== undefined) {
    conditions.push('l.message_date_ms >= ?');
    parameters.push(filters.afterMs);
  }
  if (filters.beforeMs !== undefined) {
    conditions.push('l.message_date_ms <= ?');
    parameters.push(filters.beforeMs);
  }
  if (filters.contactNames && filters.contactNames.length > 0) {
    conditions.push(
      `(${filters.contactNames
        .map(() => `LOWER(l.contact_name) LIKE LOWER(?) ESCAPE '\\'`)
        .join(' OR ')})`,
    );
    parameters.push(...filters.contactNames.map(escapeLikePattern));
    conditions.push('l.is_from_me = 0');
  }

  return {
    clause: conditions.length > 0 ? `AND ${conditions.join(' AND ')}` : '',
    parameters,
  };
}

function toMessageKeywordSearchResult(
  row: Record<string, SQLOutputValue>,
): MessageKeywordSearchResult {
  if (
    typeof row.chunkId !== 'string' ||
    typeof row.sourceId !== 'string' ||
    typeof row.chunkIndex !== 'number' ||
    typeof row.text !== 'string' ||
    (row.contactName !== null && typeof row.contactName !== 'string') ||
    (row.messageDateMs !== null && typeof row.messageDateMs !== 'number') ||
    typeof row.keywordScore !== 'number'
  ) {
    throw new Error('Unexpected keyword search result in the processing ledger.');
  }

  return {
    chunkId: row.chunkId,
    sourceId: row.sourceId,
    chunkIndex: row.chunkIndex,
    text: row.text,
    contactName: row.contactName,
    messageDateMs: row.messageDateMs,
    keywordScore: row.keywordScore,
    feedback: null,
  };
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

function toMessageChunkEmbeddingRecord(
  row: Record<string, SQLOutputValue>,
): MessageChunkEmbeddingRecord {
  if (
    typeof row.chunkId !== 'string' ||
    typeof row.sourceId !== 'string' ||
    typeof row.chunkIndex !== 'number' ||
    typeof row.contentHash !== 'string' ||
    typeof row.text !== 'string' ||
    typeof row.embeddingJson !== 'string' ||
    typeof row.dimensions !== 'number' ||
    typeof row.createdAtMs !== 'number'
  ) {
    throw new Error('Unexpected row format in the message embeddings table.');
  }

  const parsed: unknown = JSON.parse(row.embeddingJson);
  if (
    !Array.isArray(parsed) ||
    parsed.length !== row.dimensions ||
    !parsed.every(
      (value) => typeof value === 'number' && Number.isFinite(value),
    )
  ) {
    throw new Error('Unexpected embedding format in the message ledger.');
  }

  return {
    chunkId: row.chunkId,
    sourceId: row.sourceId,
    chunkIndex: row.chunkIndex,
    contentHash: row.contentHash,
    text: row.text,
    vector: parsed,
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
        handle TEXT,
        contact_name TEXT,
        chat_name TEXT,
        conversation_id TEXT,
        is_from_me INTEGER,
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
      CREATE TABLE IF NOT EXISTS message_chunk_embeddings (
        chunk_id TEXT PRIMARY KEY NOT NULL,
        embedding_json TEXT NOT NULL,
        dimensions INTEGER NOT NULL CHECK (dimensions > 0),
        created_at_ms INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS message_search_feedback (
        query_hash TEXT NOT NULL,
        chunk_id TEXT NOT NULL,
        vote TEXT NOT NULL CHECK (vote IN ('up', 'down', 'neutral')),
        updated_at_ms INTEGER NOT NULL,
        PRIMARY KEY (query_hash, chunk_id)
      );
    `);

    this.ensureColumn('chunked_at_ms');
    this.ensureColumn('embedded_at_ms');
    this.ensureColumn('vector_stored_at_ms');
    this.ensureColumn('handle', 'TEXT');
    this.ensureColumn('contact_name', 'TEXT');
    this.ensureColumn('chat_name', 'TEXT');
    this.ensureColumn('conversation_id', 'TEXT');
    this.ensureColumn('is_from_me', 'INTEGER');
    this.database.exec(`
      CREATE INDEX IF NOT EXISTS message_processing_ledger_search_idx
        ON message_processing_ledger(message_date_ms, contact_name, is_from_me);
    `);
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
    const deleteEmbeddingsStatement = this.database.prepare(`
      DELETE FROM message_chunk_embeddings
      WHERE chunk_id IN (
        SELECT chunk_id FROM message_chunks WHERE source_id = ?
      );
    `);
    const statement = this.database.prepare(`
      INSERT INTO message_processing_ledger (
        source_id,
        content_hash,
        message_date_ms,
        handle,
        contact_name,
        chat_name,
        conversation_id,
        is_from_me,
        status,
        first_seen_at_ms,
        last_seen_at_ms
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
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
        handle = excluded.handle,
        contact_name = excluded.contact_name,
        chat_name = excluded.chat_name,
        conversation_id = excluded.conversation_id,
        is_from_me = excluded.is_from_me,
        last_seen_at_ms = excluded.last_seen_at_ms;
    `);

    for (const message of messages) {
      const contentHash = getMessageContentHash(message);
      const existingHash = existingHashStatement.get(message.sourceId)
        ?.content_hash;
      if (typeof existingHash === 'string' && existingHash !== contentHash) {
        deleteEmbeddingsStatement.run(message.sourceId);
        deleteChunksStatement.run(message.sourceId);
      }
      statement.run(
        message.sourceId,
        contentHash,
        message.appleDate,
        message.handle,
        message.contactName,
        message.chatName,
        message.conversationId,
        Number(message.isFromMe),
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

  getUnembeddedMessageChunks(): MessageChunkRecord[] {
    return this.database
      .prepare(`
        SELECT
          c.chunk_id AS chunkId,
          c.source_id AS sourceId,
          c.chunk_index AS chunkIndex,
          c.content_hash AS contentHash,
          c.text,
          c.created_at_ms AS createdAtMs
        FROM message_chunks c
        JOIN message_processing_ledger l ON l.source_id = c.source_id
        LEFT JOIN message_chunk_embeddings e ON e.chunk_id = c.chunk_id
        WHERE l.status = 'pending'
          AND l.chunked_at_ms IS NOT NULL
          AND l.content_hash = c.content_hash
          AND e.chunk_id IS NULL
        ORDER BY l.message_date_ms ASC, c.chunk_index ASC;
      `)
      .all()
      .map(toMessageChunkRecord);
  }

  getMessageChunkEmbeddings(
    sourceId: string,
  ): MessageChunkEmbeddingRecord[] {
    return this.database
      .prepare(`
        SELECT
          c.chunk_id AS chunkId,
          c.source_id AS sourceId,
          c.chunk_index AS chunkIndex,
          c.content_hash AS contentHash,
          c.text,
          e.embedding_json AS embeddingJson,
          e.dimensions,
          e.created_at_ms AS createdAtMs
        FROM message_chunks c
        JOIN message_chunk_embeddings e ON e.chunk_id = c.chunk_id
        WHERE c.source_id = ?
        ORDER BY c.chunk_index ASC;
      `)
      .all(sourceId)
      .map(toMessageChunkEmbeddingRecord);
  }

  getUnstoredMessageChunkEmbeddings(): MessageChunkEmbeddingRecord[] {
    return this.database
      .prepare(`
        SELECT
          c.chunk_id AS chunkId,
          c.source_id AS sourceId,
          c.chunk_index AS chunkIndex,
          c.content_hash AS contentHash,
          c.text,
          e.embedding_json AS embeddingJson,
          e.dimensions,
          e.created_at_ms AS createdAtMs
        FROM message_chunks c
        JOIN message_processing_ledger l ON l.source_id = c.source_id
        JOIN message_chunk_embeddings e ON e.chunk_id = c.chunk_id
        WHERE l.status = 'pending'
          AND l.embedded_at_ms IS NOT NULL
          AND l.vector_stored_at_ms IS NULL
          AND l.content_hash = c.content_hash
        ORDER BY l.message_date_ms ASC, c.chunk_index ASC;
      `)
      .all()
      .map(toMessageChunkEmbeddingRecord);
  }

  findSearchSourceIds(filters: MessageSearchFilters): string[] {
    const filter = getSearchFilterClause(filters);
    return this.database
      .prepare(`
        SELECT l.source_id
        FROM message_processing_ledger l
        WHERE l.status = 'processed'
          AND l.vector_stored_at_ms IS NOT NULL
          ${filter.clause}
        ORDER BY l.message_date_ms DESC;
      `)
      .all(...filter.parameters)
      .map((row) => {
        if (typeof row.source_id !== 'string') {
          throw new Error('Unexpected source ID in message search metadata.');
        }
        return row.source_id;
      });
  }

  getSearchContactNames(): string[] {
    return this.database
      .prepare(`
        SELECT DISTINCT contact_name
        FROM message_processing_ledger
        WHERE contact_name IS NOT NULL AND contact_name != '';
      `)
      .all()
      .map((row) => {
        if (typeof row.contact_name !== 'string') {
          throw new Error('Unexpected contact name in message search metadata.');
        }
        return row.contact_name;
      });
  }

  searchKeywordMessageChunks(
    terms: string[],
    filters: MessageSearchFilters,
    limit: number,
  ): MessageKeywordSearchResult[] {
    const uniqueTerms = [...new Set(terms.map((term) => term.toLowerCase()))];
    if (uniqueTerms.length === 0) {
      return [];
    }
    if (!Number.isInteger(limit) || limit < 1) {
      throw new Error('Invalid keyword search limit.');
    }

    const patterns = uniqueTerms.map(escapeLikePattern);
    const termConditions = uniqueTerms
      .map(() => `LOWER(c.text) LIKE LOWER(?) ESCAPE '\\'`)
      .join(' OR ');
    const scoreExpression = uniqueTerms
      .map(
        () =>
          `(CASE WHEN LOWER(c.text) LIKE LOWER(?) ESCAPE '\\' THEN 1 ELSE 0 END)`,
      )
      .join(' + ');
    const filter = getSearchFilterClause(filters);
    const rows = this.database
      .prepare(`
        SELECT
          c.chunk_id AS chunkId,
          c.source_id AS sourceId,
          c.chunk_index AS chunkIndex,
          c.text,
          l.contact_name AS contactName,
          l.message_date_ms AS messageDateMs,
          (${scoreExpression}) AS keywordScore
        FROM message_chunks c
        JOIN message_processing_ledger l ON l.source_id = c.source_id
        WHERE l.status = 'processed'
          AND l.vector_stored_at_ms IS NOT NULL
          AND l.content_hash = c.content_hash
          ${filter.clause}
          AND (${termConditions})
        ORDER BY keywordScore DESC, l.message_date_ms DESC
        LIMIT ?;
      `)
      .all(...patterns, ...filter.parameters, ...patterns, limit);
    return rows.map(toMessageKeywordSearchResult);
  }

  getMessageSearchMetadata(
    sourceIds: string[],
  ): Map<string, MessageSearchSourceMetadata> {
    if (sourceIds.length === 0) {
      return new Map();
    }

    const placeholders = sourceIds.map(() => '?').join(', ');
    const rows = this.database
      .prepare(`
        SELECT
          source_id AS sourceId,
          contact_name AS contactName,
          message_date_ms AS messageDateMs
        FROM message_processing_ledger
        WHERE source_id IN (${placeholders});
      `)
      .all(...sourceIds);
    const metadata = new Map<string, MessageSearchSourceMetadata>();
    for (const row of rows) {
      if (
        typeof row.sourceId !== 'string' ||
        (row.contactName !== null && typeof row.contactName !== 'string') ||
        (row.messageDateMs !== null && typeof row.messageDateMs !== 'number')
      ) {
        throw new Error('Unexpected source metadata in the processing ledger.');
      }
      metadata.set(row.sourceId, {
        contactName: row.contactName,
        messageDateMs: row.messageDateMs,
      });
    }
    return metadata;
  }

  getMessageSearchFeedback(
    query: string,
    chunkIds: string[],
  ): Map<string, IMessageSearchFeedbackVote> {
    if (chunkIds.length === 0) {
      return new Map();
    }

    const placeholders = chunkIds.map(() => '?').join(', ');
    const rows = this.database
      .prepare(`
        SELECT chunk_id AS chunkId, vote
        FROM message_search_feedback
        WHERE query_hash = ? AND chunk_id IN (${placeholders});
      `)
      .all(getNormalizedSearchQueryHash(query), ...chunkIds);
    const feedback = new Map<string, IMessageSearchFeedbackVote>();
    for (const row of rows) {
      if (
        typeof row.chunkId !== 'string' ||
        (row.vote !== 'up' && row.vote !== 'down' && row.vote !== 'neutral')
      ) {
        throw new Error('Unexpected message search feedback in the ledger.');
      }
      feedback.set(row.chunkId, row.vote);
    }
    return feedback;
  }

  recordMessageSearchFeedback(
    query: string,
    chunkId: string,
    vote: IMessageSearchFeedbackVote,
    updatedAtMs = Date.now(),
  ): void {
    const chunk = this.database
      .prepare('SELECT 1 FROM message_chunks WHERE chunk_id = ?;')
      .get(chunkId);
    if (!chunk) {
      throw new Error('Cannot vote on a message chunk that was not indexed.');
    }

    this.database
      .prepare(`
        INSERT INTO message_search_feedback (
          query_hash, chunk_id, vote, updated_at_ms
        ) VALUES (?, ?, ?, ?)
        ON CONFLICT(query_hash, chunk_id) DO UPDATE SET
          vote = excluded.vote,
          updated_at_ms = excluded.updated_at_ms;
      `)
      .run(getNormalizedSearchQueryHash(query), chunkId, vote, updatedAtMs);
  }

  storeMessageChunkEmbeddings(
    sourceId: string,
    expectedContentHash: string,
    embeddings: MessageChunkEmbedding[],
    embeddedAtMs = Date.now(),
  ): boolean {
    if (embeddings.length === 0) {
      throw new Error('Cannot store an empty set of message embeddings.');
    }

    const dimensions = embeddings[0]?.vector.length;
    if (
      dimensions === undefined ||
      dimensions === 0 ||
      embeddings.some(
        (embedding) =>
          embedding.sourceId !== sourceId ||
          embedding.contentHash !== expectedContentHash ||
          embedding.vector.length !== dimensions ||
          !embedding.vector.every(Number.isFinite),
      )
    ) {
      throw new Error('Message embeddings have an invalid shape or value.');
    }

    let stored = false;
    this.inTransaction(() => {
      const record = this.getRecord(sourceId);
      if (
        !record ||
        record.status !== 'pending' ||
        record.contentHash !== expectedContentHash ||
        record.chunkedAtMs === null
      ) {
        return;
      }

      const chunks = this.getMessageChunks(sourceId);
      const embeddingsByChunkId = new Map(
        embeddings.map((embedding) => [embedding.chunkId, embedding]),
      );
      if (
        embeddingsByChunkId.size !== embeddings.length ||
        chunks.length !== embeddings.length ||
        chunks.some(
          (chunk) =>
            chunk.contentHash !== expectedContentHash ||
            !embeddingsByChunkId.has(chunk.chunkId),
        )
      ) {
        throw new Error(
          `Embeddings do not match all current chunks for message ${sourceId}.`,
        );
      }

      const insertEmbeddingStatement = this.database.prepare(`
        INSERT INTO message_chunk_embeddings (
          chunk_id, embedding_json, dimensions, created_at_ms
        ) VALUES (?, ?, ?, ?)
        ON CONFLICT(chunk_id) DO UPDATE SET
          embedding_json = excluded.embedding_json,
          dimensions = excluded.dimensions,
          created_at_ms = excluded.created_at_ms;
      `);
      for (const embedding of embeddings) {
        insertEmbeddingStatement.run(
          embedding.chunkId,
          JSON.stringify(embedding.vector),
          dimensions,
          embeddedAtMs,
        );
      }

      this.database
        .prepare(`
          UPDATE message_processing_ledger
          SET embedded_at_ms = COALESCE(embedded_at_ms, ?)
          WHERE source_id = ? AND content_hash = ? AND status = 'pending'
            AND chunked_at_ms IS NOT NULL
            AND NOT EXISTS (
              SELECT 1
              FROM message_chunks c
              LEFT JOIN message_chunk_embeddings e ON e.chunk_id = c.chunk_id
              WHERE c.source_id = message_processing_ledger.source_id
                AND c.content_hash = message_processing_ledger.content_hash
                AND e.chunk_id IS NULL
            );
        `)
        .run(embeddedAtMs, sourceId, expectedContentHash);
      stored = true;
    });
    return stored;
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

  markMessageVectorStoreComplete(
    sourceId: string,
    expectedContentHash: string,
    expectedChunkIds: string[],
    storedAtMs = Date.now(),
  ): boolean {
    if (expectedChunkIds.length === 0) {
      throw new Error('Cannot complete storage for an empty message.');
    }

    let completed = false;
    this.inTransaction(() => {
      const record = this.getRecord(sourceId);
      if (
        !record ||
        record.status !== 'pending' ||
        record.contentHash !== expectedContentHash ||
        record.embeddedAtMs === null
      ) {
        return;
      }

      const chunks = this.getMessageChunks(sourceId);
      const embeddings = this.getMessageChunkEmbeddings(sourceId);
      const expectedIds = new Set(expectedChunkIds);
      if (
        expectedIds.size !== expectedChunkIds.length ||
        chunks.length !== expectedIds.size ||
        embeddings.length !== expectedIds.size ||
        chunks.some(
          (chunk) =>
            chunk.contentHash !== expectedContentHash ||
            !expectedIds.has(chunk.chunkId),
        ) ||
        embeddings.some((embedding) => !expectedIds.has(embedding.chunkId))
      ) {
        throw new Error(
          `Stored chunks do not match all current chunks for message ${sourceId}.`,
        );
      }

      const result = this.database
        .prepare(`
          UPDATE message_processing_ledger
          SET vector_stored_at_ms = ?, status = 'processed', processed_at_ms = ?
          WHERE source_id = ? AND content_hash = ? AND status = 'pending'
            AND embedded_at_ms IS NOT NULL;
        `)
        .run(storedAtMs, storedAtMs, sourceId, expectedContentHash);
      completed = Number(result.changes) === 1;
    });
    return completed;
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

  private ensureColumn(
    columnName: string,
    columnType: 'INTEGER' | 'TEXT' = 'INTEGER',
  ): void {
    const columns = this.database
      .prepare('PRAGMA table_info(message_processing_ledger);')
      .all()
      .map((row) => row.name);
    if (!columns.includes(columnName)) {
      this.database.exec(
        `ALTER TABLE message_processing_ledger ADD COLUMN ${columnName} ${columnType};`,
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
