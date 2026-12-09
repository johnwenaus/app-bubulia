import { describe, expect, it } from 'vitest';
import type { IMessagePreview } from '../../shared/contracts/app-api';
import { chunkMessages } from './message-chunker';
import { MessageProcessingLedger } from './message-processing-ledger';

function createMessage(
  text: string,
  overrides: Partial<IMessagePreview> = {},
): IMessagePreview {
  return {
    id: 123,
    sourceId: 'imessage:123',
    text,
    isFromMe: false,
    appleDate: 1_767_000_000_000,
    handle: '+15551234567',
    contactName: null,
    chatName: null,
    conversationId: 'chat-123',
    ...overrides,
  };
}

describe('MessageProcessingLedger', () => {
  it('chunks unseen messages once and preserves them on repeated reads', () => {
    const ledger = new MessageProcessingLedger(':memory:');
    const message = createMessage('Dinner at 6?');

    ledger.recordAndChunkMessages([message], chunkMessages([message]), 100);
    const firstRecord = ledger.getRecord(message.sourceId);
    ledger.recordAndChunkMessages([message], chunkMessages([message]), 200);

    expect(firstRecord).toMatchObject({
      sourceId: message.sourceId,
      status: 'pending',
      firstSeenAtMs: 100,
      lastSeenAtMs: 100,
      chunkedAtMs: 100,
      processedAtMs: null,
    });
    expect(ledger.getRecord(message.sourceId)).toMatchObject({
      status: 'pending',
      firstSeenAtMs: 100,
      lastSeenAtMs: 200,
      chunkedAtMs: 100,
    });
    expect(ledger.getUnchunkedSourceIds()).toEqual([]);
    expect(ledger.getMessageChunks(message.sourceId)).toMatchObject([
      { sourceId: message.sourceId, chunkIndex: 0, text: message.text },
    ]);
    ledger.close();
  });

  it('replaces its chunk when message content changes', () => {
    const ledger = new MessageProcessingLedger(':memory:');
    const message = createMessage('Dinner at 6?');
    ledger.recordAndChunkMessages([message], chunkMessages([message]), 100);
    const originalHash = ledger.getRecord(message.sourceId)?.contentHash;

    if (originalHash === undefined) {
      throw new Error('Expected the new message to have a content hash.');
    }
    const originalChunk = ledger.getMessageChunks(message.sourceId)[0];
    if (originalChunk === undefined) {
      throw new Error('Expected the new message to have a chunk.');
    }
    expect(
      ledger.storeMessageChunkEmbeddings(
        message.sourceId,
        originalHash,
        [
          {
            chunkId: originalChunk.chunkId,
            sourceId: message.sourceId,
            contentHash: originalHash,
            vector: [0.1, 0.2],
          },
        ],
        150,
      ),
    ).toBe(true);

    expect(ledger.getRecord(message.sourceId)?.embeddedAtMs).toBe(150);
    const updatedMessage = createMessage('Dinner at 7?');
    ledger.recordAndChunkMessages(
      [updatedMessage],
      chunkMessages([updatedMessage]),
      200,
    );
    expect(ledger.getRecord(message.sourceId)).toMatchObject({
      status: 'pending',
      firstSeenAtMs: 100,
      lastSeenAtMs: 200,
      chunkedAtMs: 200,
      processedAtMs: null,
      embeddedAtMs: null,
    });
    expect(ledger.getMessageChunkEmbeddings(message.sourceId)).toEqual([]);
    expect(ledger.getMessageChunks(message.sourceId)).toMatchObject([
      { text: 'Dinner at 7?' },
    ]);
    expect(ledger.markProcessed(message.sourceId, originalHash)).toBe(false);
    ledger.close();
  });

  it('splits long messages into ordered chunks without dropping text', () => {
    const ledger = new MessageProcessingLedger(':memory:');
    const text = 'message contents '.repeat(100);
    const message = createMessage(text);

    ledger.recordAndChunkMessages([message], chunkMessages([message]), 100);

    const chunks = ledger.getMessageChunks(message.sourceId);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.map((chunk) => chunk.text).join('')).toBe(text);
    expect(chunks.every((chunk) => Array.from(chunk.text).length <= 1200)).toBe(
      true,
    );
    expect(chunks.map((chunk) => chunk.chunkIndex)).toEqual(
      chunks.map((_, index) => index),
    );
    ledger.close();
  });

  it('filters keyword candidates by contact and date and stores query-specific votes', () => {
    const ledger = new MessageProcessingLedger(':memory:');
    const now = 1_800_000_000_000;
    const messages = [
      createMessage('IXL completed at P.9 on Monday', {
        id: 123,
        sourceId: 'imessage:123',
        contactName: 'Margaret',
        appleDate: now - 2 * 24 * 60 * 60 * 1000,
      }),
      createMessage('IXL work update with P.9', {
        id: 456,
        sourceId: 'imessage:456',
        contactName: 'Previous Manager',
        appleDate: now - 24 * 60 * 60 * 1000,
      }),
      createMessage('IXL reminder from me', {
        id: 789,
        sourceId: 'imessage:789',
        contactName: 'Margaret',
        isFromMe: true,
        appleDate: now - 24 * 60 * 60 * 1000,
      }),
    ];
    const chunks = messages.flatMap((message) => chunkMessages([message]));
    ledger.recordAndChunkMessages(messages, chunks, now);

    for (const message of messages) {
      const record = ledger.getRecord(message.sourceId);
      const messageChunks = ledger.getMessageChunks(message.sourceId);
      if (!record || messageChunks.length !== 1) {
        throw new Error('Expected the test message to have one chunk.');
      }
      const chunk = messageChunks[0];
      if (!chunk) {
        throw new Error('Expected the test chunk to exist.');
      }
      expect(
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
          now,
        ),
      ).toBe(true);
      expect(
        ledger.markMessageVectorStoreComplete(
          message.sourceId,
          record.contentHash,
          [chunk.chunkId],
          now,
        ),
      ).toBe(true);
    }

    const filters = {
      afterMs: now - 7 * 24 * 60 * 60 * 1000,
      beforeMs: now,
      contactNames: ['margaret'],
    };
    expect(ledger.findSearchSourceIds(filters)).toEqual(['imessage:123']);
    expect(
      ledger.searchKeywordMessageChunks(
        ['ixl', 'p.9'],
        filters,
        10,
      ).map(({ sourceId, keywordScore }) => ({ sourceId, keywordScore })),
    ).toEqual([{ sourceId: 'imessage:123', keywordScore: 2 }]);

    const chunkId = ledger.getMessageChunks('imessage:123')[0]?.chunkId;
    if (!chunkId) {
      throw new Error('Expected a chunk ID for the feedback test.');
    }
    ledger.recordMessageSearchFeedback('IXL last week', chunkId, 'neutral', now);
    expect(
      ledger.getMessageSearchFeedback('ixl last week', [chunkId]).get(chunkId),
    ).toBe('neutral');
    expect(
      ledger.getMessageSearchFeedback('different query', [chunkId]).has(
        chunkId,
      ),
    ).toBe(false);
    ledger.close();
  });
});
