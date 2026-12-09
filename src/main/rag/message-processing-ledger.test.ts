import { describe, expect, it } from 'vitest';
import type { IMessagePreview } from '../../shared/contracts/app-api';
import { chunkMessages } from './message-chunker';
import { MessageProcessingLedger } from './message-processing-ledger';

function createMessage(text: string): IMessagePreview {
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
});
