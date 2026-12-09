import { connect, type Connection, type Table } from '@lancedb/lancedb';
import type { MessageChunkEmbeddingRecord } from './message-processing-ledger';

const MESSAGE_CHUNKS_TABLE = 'message_chunks';

export interface MessageVectorStore {
  storeMessageChunks(
    sourceId: string,
    chunks: MessageChunkEmbeddingRecord[],
  ): Promise<void>;
  close?(): void;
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
): Promise<MessageVectorStore> {
  const connection = await connect(databasePath);
  return new LanceDbMessageStore(connection);
}

class LanceDbMessageStore implements MessageVectorStore {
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

  close(): void {
    this.connection.close();
  }

  private async getTable(initialRows: LanceDbMessageChunk[]): Promise<Table> {
    if (this.table) {
      return this.table;
    }

    const tableNames = await this.connection.tableNames();
    this.table = tableNames.includes(MESSAGE_CHUNKS_TABLE)
      ? await this.connection.openTable(MESSAGE_CHUNKS_TABLE)
      : await this.connection.createTable(MESSAGE_CHUNKS_TABLE, initialRows);
    return this.table;
  }
}
