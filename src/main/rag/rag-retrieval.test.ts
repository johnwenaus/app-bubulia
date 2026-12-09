import { describe, expect, it, vi } from 'vitest';
import type {
  IMessagePreview,
  IRetrievedMessageChunk,
} from '../../shared/contracts/app-api';
import type { MessageSearchStore } from './lancedb-message-store';
import { chunkMessages } from './message-chunker';
import { MessageProcessingLedger } from './message-processing-ledger';
import { RagRetrievalService } from './rag-retrieval';

const retrievedChunk: IRetrievedMessageChunk = {
  chunkId: 'imessage:123:hash:0',
  sourceId: 'imessage:123',
  chunkIndex: 0,
  text: 'Dinner is at six.',
  contactName: null,
  messageDateMs: null,
  feedback: null,
};

function createSearchStore(
  hasChunks = true,
  results: IRetrievedMessageChunk[] = [retrievedChunk],
): MessageSearchStore & {
  hasMessageChunks: ReturnType<typeof vi.fn>;
  searchMessageChunks: ReturnType<typeof vi.fn>;
} {
  return {
    storeMessageChunks: vi.fn(async () => {}),
    close: vi.fn(),
    hasMessageChunks: vi.fn(async () => hasChunks),
    searchMessageChunks: vi.fn(async () => results),
  };
}

function addProcessedMessage(
  ledger: MessageProcessingLedger,
  message: IMessagePreview,
  createdAtMs: number,
): IRetrievedMessageChunk {
  const chunks = chunkMessages([message]);
  ledger.recordAndChunkMessages([message], chunks, createdAtMs);
  const record = ledger.getRecord(message.sourceId);
  const chunk = ledger.getMessageChunks(message.sourceId)[0];
  if (!record || !chunk) {
    throw new Error('Expected the search fixture to be chunked.');
  }
  ledger.storeMessageChunkEmbeddings(
    message.sourceId,
    record.contentHash,
    [
      {
        chunkId: chunk.chunkId,
        sourceId: message.sourceId,
        contentHash: record.contentHash,
        vector: [0.1, 0.2],
      },
    ],
    createdAtMs,
  );
  ledger.markMessageVectorStoreComplete(
    message.sourceId,
    record.contentHash,
    [chunk.chunkId],
    createdAtMs,
  );
  return {
    chunkId: chunk.chunkId,
    sourceId: chunk.sourceId,
    chunkIndex: chunk.chunkIndex,
    text: chunk.text,
    contactName: message.contactName,
    messageDateMs: message.appleDate,
    feedback: null,
  };
}

describe('RagRetrievalService', () => {
  it('embeds a question locally and returns matching source chunks', async () => {
    const vector = Array.from({ length: 384 }, () => 0.1);
    const embed = vi.fn(async () => [vector]);
    const vectorStore = createSearchStore();
    const ledger = new MessageProcessingLedger(':memory:');
    const service = new RagRetrievalService({ embed }, vectorStore, ledger);

    await expect(service.search('  When is dinner?  ')).resolves.toEqual({
      chunks: [retrievedChunk],
    });

    expect(embed).toHaveBeenCalledWith(['When is dinner?']);
    expect(vectorStore.searchMessageChunks).toHaveBeenCalledWith(
      vector,
      200,
      undefined,
    );
    ledger.close();
  });

  it('returns at most 200 distinct messages, using the best-ranked chunk per message', async () => {
    const matchingChunks = [
      retrievedChunk,
      {
        ...retrievedChunk,
        chunkId: 'imessage:123:hash:1',
        chunkIndex: 1,
        text: 'A lower-ranked chunk from the same message.',
      },
      ...Array.from({ length: 200 }, (_, index) => ({
        ...retrievedChunk,
        chunkId: `imessage:${index + 124}:hash:0`,
        sourceId: `imessage:${index + 124}`,
        text: `Message ${index + 124}`,
      })),
    ];
    const vector = Array.from({ length: 384 }, () => 0.1);
    const vectorStore = createSearchStore(true, matchingChunks);
    const ledger = new MessageProcessingLedger(':memory:');
    const service = new RagRetrievalService(
      { embed: vi.fn(async () => [vector]) },
      vectorStore,
      ledger,
    );

    const result = await service.search('What are these messages about?');

    expect(vectorStore.searchMessageChunks).toHaveBeenCalledWith(
      vector,
      200,
      undefined,
    );
    expect(result.chunks).toHaveLength(200);
    expect(new Set(result.chunks.map((chunk) => chunk.sourceId)).size).toBe(200);
    expect(result.chunks[0]).toEqual(retrievedChunk);
    expect(result.chunks.some((chunk) => chunk.chunkIndex === 1)).toBe(false);
    ledger.close();
  });

  it('returns no results without loading embeddings when the index is empty', async () => {
    const embed = vi.fn(async () => []);
    const vectorStore = createSearchStore(false);
    const ledger = new MessageProcessingLedger(':memory:');
    const service = new RagRetrievalService({ embed }, vectorStore, ledger);

    await expect(service.search('When is dinner?')).resolves.toEqual({
      chunks: [],
    });
    expect(embed).not.toHaveBeenCalled();
    expect(vectorStore.searchMessageChunks).not.toHaveBeenCalled();
    ledger.close();
  });

  it('rejects invalid questions and malformed query embeddings', async () => {
    const vectorStore = createSearchStore();
    const ledger = new MessageProcessingLedger(':memory:');
    const service = new RagRetrievalService(
      { embed: vi.fn(async () => [[0.1]]) },
      vectorStore,
      ledger,
    );

    await expect(service.search('   ')).rejects.toThrow(
      'Enter a question of 2,000 characters or fewer.',
    );
    await expect(service.search('a'.repeat(2_001))).rejects.toThrow(
      'Enter a question of 2,000 characters or fewer.',
    );
    await expect(service.search('Valid question')).rejects.toThrow(
      'The embedding model returned an invalid query vector.',
    );
    expect(vectorStore.searchMessageChunks).not.toHaveBeenCalled();
    ledger.close();
  });

  it('refreshes and applies sender/date filters before hybrid ranking', async () => {
    const now = Date.now();
    const ledger = new MessageProcessingLedger(':memory:');
    const message = addProcessedMessage(
      ledger,
      {
        id: 123,
        sourceId: 'imessage:123',
        text: 'IXL completed at P.9 on Monday',
        isFromMe: false,
        appleDate: now - 2 * 24 * 60 * 60 * 1000,
        handle: '+15551234567',
        contactName: 'Margaret',
        chatName: null,
        conversationId: 'chat-123',
      },
      now,
    );
    const query = 'Show me IXL Margaret last week';
    ledger.recordMessageSearchFeedback(query, message.chunkId, 'neutral', now);
    const vectorStore = createSearchStore(true, []);
    const vector = Array.from({ length: 384 }, () => 0.1);
    const refreshMessages = vi.fn(async () => ({
      status: 'connected' as const,
      messages: [],
    }));
    const service = new RagRetrievalService(
      { embed: vi.fn(async () => [vector]) },
      vectorStore,
      ledger,
      refreshMessages,
    );

    await expect(service.search(query)).resolves.toEqual({
      chunks: [{ ...message, feedback: 'neutral' }],
    });

    expect(refreshMessages).toHaveBeenCalledWith('past-week');
    expect(vectorStore.searchMessageChunks).toHaveBeenCalledWith(
      vector,
      200,
      ['imessage:123'],
    );
    ledger.close();
  });
});
