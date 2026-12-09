import { connect, type Connection, type Table } from '@lancedb/lancedb';
import type { IRetrievedMessageChunk } from '../../shared/contracts/app-api';
import type { MessageChunkEmbeddingRecord } from './message-processing-ledger';

const MESSAGE_CHUNKS_TABLE = 'message_chunks';

export interface MessageVectorStore {
  storeMessageChunks(
    sourceId: string,
    chunks: MessageChunkEmbeddingRecord[],
  ): Promise<void>;
  close?(): void;
}

export interface MessageSearchStore extends MessageVectorStore {
  hasMessageChunks(): Promise<boolean>;
  searchMessageChunks(
    vector: number[],
    limit: number,
    sourceIds?: string[],
  ): Promise<IRetrievedMessageChunk[]>;
}

interface LanceDbMessageChunk extends Record<string, unknown> {
  chunk_id: string;
  source_id: string;
  chunk_index: number;
  content_hash: string;
  text: string;
  vector: number[];
  created_at_ms: number;
}

function escapeSqlString(value: string): string {
  return value.replaceAll("'", "''");
}

export async function createLanceDbMessageStore(
  databasePath: string,
): Promise<MessageSearchStore> {
  const connection = await connect(databasePath);
  return new LanceDbMessageStore(connection);
}

class LanceDbMessageStore implements MessageSearchStore {
  private table: Table | undefined;

  constructor(private readonly connection: Connection) {}

  async storeMessageChunks(
    sourceId: string,
    chunks: MessageChunkEmbeddingRecord[],
  ): Promise<void> {
    if (
      chunks.length === 0 ||
      chunks.some((chunk) => chunk.sourceId !== sourceId)
    ) {
      throw new Error(
        `Cannot store an empty or mixed-source chunk set for ${sourceId}.`,
      );
    }

    const dimensions = chunks[0]?.vector.length;
    if (
      dimensions === undefined ||
      dimensions === 0 ||
      chunks.some(
        (chunk) =>
          chunk.vector.length !== dimensions ||
          !chunk.vector.every(Number.isFinite),
      )
    ) {
      throw new Error(`Invalid embedding vectors for message ${sourceId}.`);
    }

    const rows: LanceDbMessageChunk[] = chunks.map((chunk) => ({
      chunk_id: chunk.chunkId,
      source_id: chunk.sourceId,
      chunk_index: chunk.chunkIndex,
      content_hash: chunk.contentHash,
      text: chunk.text,
      vector: chunk.vector,
      created_at_ms: chunk.createdAtMs,
    }));
    const table = await this.getTable(rows);

    await table
      .mergeInsert('chunk_id')
      .whenMatchedUpdateAll()
      .whenNotMatchedInsertAll()
      .whenNotMatchedBySourceDelete({
        where: `source_id = '${escapeSqlString(sourceId)}'`,
      })
      .execute(rows);
  }

  async hasMessageChunks(): Promise<boolean> {
    const table = await this.getExistingTable();
    if (!table) {
      return false;
    }

    const rows = await table.query().select(['chunk_id']).limit(1).toArray();
    return rows.length > 0;
  }

  async searchMessageChunks(
    vector: number[],
    limit: number,
    sourceIds?: string[],
  ): Promise<IRetrievedMessageChunk[]> {
    if (
      vector.length === 0 ||
      !vector.every(Number.isFinite) ||
      !Number.isInteger(limit) ||
      limit < 1
    ) {
      throw new Error('Invalid vector search parameters.');
    }

    const table = await this.getExistingTable();
    if (!table) {
      return [];
    }

    if (sourceIds && sourceIds.length === 0) {
      return [];
    }

    let query = table.vectorSearch(vector);
    if (sourceIds) {
      const sourceFilter = sourceIds
        .map((sourceId) => `'${escapeSqlString(sourceId)}'`)
        .join(', ');
      query = query.where(`source_id IN (${sourceFilter})`);
    }
    const rows: unknown[] = await query.limit(limit).toArray();
    return rows.map(toRetrievedMessageChunk);
  }

  close(): void {
    this.connection.close();
  }

  private async getTable(initialRows: LanceDbMessageChunk[]): Promise<Table> {
    if (this.table) {
      return this.table;
    }

    this.table =
      (await this.getExistingTable()) ??
      (await this.connection.createTable(MESSAGE_CHUNKS_TABLE, initialRows));
    return this.table;
  }

  private async getExistingTable(): Promise<Table | undefined> {
    if (this.table) {
      return this.table;
    }

    const tableNames = await this.connection.tableNames();
    if (!tableNames.includes(MESSAGE_CHUNKS_TABLE)) {
      return undefined;
    }

    this.table = await this.connection.openTable(MESSAGE_CHUNKS_TABLE);
    return this.table;
  }
}

function toRetrievedMessageChunk(row: unknown): IRetrievedMessageChunk {
  if (typeof row !== 'object' || row === null) {
    throw new Error('LanceDB returned an invalid message chunk.');
  }

  const record = row as Record<string, unknown>;
  if (
    typeof record.chunk_id !== 'string' ||
    typeof record.source_id !== 'string' ||
    typeof record.chunk_index !== 'number' ||
    !Number.isInteger(record.chunk_index) ||
    record.chunk_index < 0 ||
    typeof record.text !== 'string'
  ) {
    throw new Error('LanceDB returned an invalid message chunk.');
  }

  return {
    chunkId: record.chunk_id,
    sourceId: record.source_id,
    chunkIndex: record.chunk_index,
    text: record.text,
    contactName: null,
    messageDateMs: null,
    feedback: null,
  };
}
