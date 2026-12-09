import type {
  IMessagePreview,
  IMessageReadResult,
} from '../../shared/contracts/app-api';
import { chunkMessages, type MessageChunk } from './message-chunker';
import {
  MessageProcessingLedger,
  type MessageChunkEmbeddingRecord,
} from './message-processing-ledger';
import type { MessageEmbedder } from './message-embedder';
import type { MessageVectorStore } from './lancedb-message-store';

type MessageReadFunction = () => Promise<IMessageReadResult>;
type MessageChunker = (messages: IMessagePreview[]) => MessageChunk[];

function groupChunksBySource<T extends { sourceId: string }>(
  chunks: T[],
): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const chunk of chunks) {
    const sourceChunks = grouped.get(chunk.sourceId) ?? [];
    sourceChunks.push(chunk);
    grouped.set(chunk.sourceId, sourceChunks);
  }
  return grouped;
}

export class RagIngestionService {
  private ingestionQueue: Promise<void> = Promise.resolve();

  constructor(
    private readonly ledger: MessageProcessingLedger,
    private readonly embedder: MessageEmbedder,
    private readonly vectorStore: MessageVectorStore,
    private readonly chunk: MessageChunker = chunkMessages,
  ) {}

  ingest(readMessages: MessageReadFunction): Promise<IMessageReadResult> {
    const ingestion = this.ingestionQueue.then(() =>
      this.ingestOnce(readMessages),
    );
    this.ingestionQueue = ingestion.then(
      () => undefined,
      () => undefined,
    );
    return ingestion;
  }

  private async ingestOnce(
    readMessages: MessageReadFunction,
  ): Promise<IMessageReadResult> {
    const result = await readMessages();
    if (result.status === 'connected') {
      const messagesToChunk = this.ledger.getMessagesNeedingChunking(
        result.messages,
      );
      const chunks =
        messagesToChunk.length > 0 ? this.chunk(messagesToChunk) : [];
      this.ledger.recordAndChunkMessages(result.messages, chunks);
      for (const [sourceId, sourceChunks] of groupChunksBySource(
        this.ledger.getUnembeddedMessageChunks(),
      )) {
        const contentHash = sourceChunks[0]?.contentHash;
        if (contentHash === undefined) {
          throw new Error(`Missing content hash for message ${sourceId}.`);
        }

        const vectors = await this.embedder.embed(
          sourceChunks.map((chunk) => chunk.text),
        );
        if (vectors.length !== sourceChunks.length) {
          throw new Error(
            `Embedding produced an unexpected vector count for message ${sourceId}.`,
          );
        }

        this.ledger.storeMessageChunkEmbeddings(
          sourceId,
          contentHash,
          sourceChunks.map((chunk, index) => {
            const vector = vectors[index];
            if (vector === undefined) {
              throw new Error(
                `Embedding is missing for chunk ${chunk.chunkId}.`,
              );
            }
            return {
              chunkId: chunk.chunkId,
              sourceId,
              contentHash,
              vector,
            };
          }),
        );
      }

      for (const [sourceId, sourceEmbeddings] of groupChunksBySource(
        this.ledger.getUnstoredMessageChunkEmbeddings(),
      )) {
        const contentHash = sourceEmbeddings[0]?.contentHash;
        if (contentHash === undefined) {
          throw new Error(`Missing content hash for message ${sourceId}.`);
        }

        await this.vectorStore.storeMessageChunks(sourceId, sourceEmbeddings);
        const completed = this.ledger.markMessageVectorStoreComplete(
          sourceId,
          contentHash,
          sourceEmbeddings.map((embedding) => embedding.chunkId),
        );
        if (!completed) {
          throw new Error(
            `Failed to mark stored chunks complete for message ${sourceId}.`,
          );
        }
      }
    }
    return result;
  }
}
