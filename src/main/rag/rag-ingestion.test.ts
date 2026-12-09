import { describe, expect, it, vi } from 'vitest';
import type {
  IMessagePreview,
  IMessageReadResult,
} from '../../shared/contracts/app-api';
import { chunkMessages } from './message-chunker';
import { RagIngestionService } from './rag-ingestion';
import { MessageProcessingLedger } from './message-processing-ledger';

const message: IMessagePreview = {
  id: 123,
  sourceId: 'imessage:123',
  text: 'Dinner at 6?',
  isFromMe: false,
  appleDate: 1_767_000_000_000,
  handle: '+15551234567',
  contactName: null,
  chatName: null,
  conversationId: 'chat-123',
};

const connectedResult: IMessageReadResult = {
  status: 'connected',
  messages: [message],
};

describe('RagIngestionService', () => {
  it('chunks then embeds manual and scheduled reads idempotently', async () => {
    const ledger = new MessageProcessingLedger(':memory:');
    const readPast24Hours = vi.fn().mockResolvedValue(connectedResult);
    const chunk = vi.fn(chunkMessages);
    const embed = vi.fn(async (texts: string[]) =>
      texts.map(() => [0.1, 0.2]),
    );
    const storeMessageChunks = vi.fn(async () => {});
    const service = new RagIngestionService(
      ledger,
      { embed },
      { storeMessageChunks },
      chunk,
    );

    await service.ingest(readPast24Hours);
    await service.ingest(readPast24Hours);

    expect(readPast24Hours).toHaveBeenCalledTimes(2);
    expect(chunk).toHaveBeenCalledTimes(1);
    expect(chunk).toHaveBeenCalledWith([message]);
    expect(embed).toHaveBeenCalledTimes(1);
    expect(embed).toHaveBeenCalledWith([message.text]);
    expect(storeMessageChunks).toHaveBeenCalledTimes(1);
    expect(storeMessageChunks).toHaveBeenCalledWith(
      message.sourceId,
      expect.arrayContaining([
        expect.objectContaining({ text: message.text, vector: [0.1, 0.2] }),
      ]),
    );
    expect(chunk.mock.invocationCallOrder[0]).toBeLessThan(
      embed.mock.invocationCallOrder[0] ?? 0,
    );
    expect(ledger.getRecord(message.sourceId)?.chunkedAtMs).not.toBeNull();
    expect(ledger.getRecord(message.sourceId)?.embeddedAtMs).not.toBeNull();
    expect(ledger.getRecord(message.sourceId)).toMatchObject({
      status: 'processed',
      vectorStoredAtMs: expect.any(Number),
      processedAtMs: expect.any(Number),
    });
    expect(ledger.getMessageChunks(message.sourceId)).toHaveLength(1);
    expect(ledger.getMessageChunks(message.sourceId)[0]?.text).toBe(message.text);
    expect(ledger.getMessageChunkEmbeddings(message.sourceId)).toMatchObject([
      { chunkIndex: 0, vector: [0.1, 0.2] },
    ]);
    ledger.close();
  });

  it('retries embedding without chunking again when embedding fails', async () => {
    const ledger = new MessageProcessingLedger(':memory:');
    const readPast24Hours = vi.fn().mockResolvedValue(connectedResult);
    const chunk = vi.fn(chunkMessages);
    const embed = vi
      .fn()
      .mockRejectedValueOnce(new Error('Embedding model unavailable.'))
      .mockResolvedValueOnce([[0.1, 0.2]]);
    const service = new RagIngestionService(
      ledger,
      { embed },
      { storeMessageChunks: vi.fn(async () => {}) },
      chunk,
    );

    await expect(service.ingest(readPast24Hours)).rejects.toThrow(
      'Embedding model unavailable.',
    );
    expect(ledger.getRecord(message.sourceId)).toMatchObject({
      chunkedAtMs: expect.any(Number),
      embeddedAtMs: null,
    });

    await service.ingest(readPast24Hours);

    expect(chunk).toHaveBeenCalledTimes(1);
    expect(embed).toHaveBeenCalledTimes(2);
    expect(ledger.getRecord(message.sourceId)?.embeddedAtMs).not.toBeNull();
    ledger.close();
  });

  it('retries LanceDB storage idempotently without embedding again', async () => {
    const ledger = new MessageProcessingLedger(':memory:');
    const readPast24Hours = vi.fn().mockResolvedValue(connectedResult);
    const chunk = vi.fn(chunkMessages);
    const embed = vi.fn(async () => [[0.1, 0.2]]);
    const storeMessageChunks = vi
      .fn()
      .mockRejectedValueOnce(new Error('LanceDB unavailable.'))
      .mockResolvedValueOnce(undefined);
    const service = new RagIngestionService(
      ledger,
      { embed },
      { storeMessageChunks },
      chunk,
    );

    await expect(service.ingest(readPast24Hours)).rejects.toThrow(
      'LanceDB unavailable.',
    );
    expect(ledger.getRecord(message.sourceId)).toMatchObject({
      status: 'pending',
      embeddedAtMs: expect.any(Number),
      vectorStoredAtMs: null,
      processedAtMs: null,
    });

    await service.ingest(readPast24Hours);

    expect(chunk).toHaveBeenCalledTimes(1);
    expect(embed).toHaveBeenCalledTimes(1);
    expect(storeMessageChunks).toHaveBeenCalledTimes(2);
    expect(ledger.getRecord(message.sourceId)).toMatchObject({
      status: 'processed',
      vectorStoredAtMs: expect.any(Number),
      processedAtMs: expect.any(Number),
    });
    ledger.close();
  });

  it('does not record or chunk messages when the source read fails', async () => {
    const ledger = new MessageProcessingLedger(':memory:');
    const service = new RagIngestionService(
      ledger,
      { embed: vi.fn() },
      { storeMessageChunks: vi.fn(async () => {}) },
    );
    await service.ingest(
      vi.fn().mockResolvedValue({
        status: 'unavailable',
        messages: [],
        error: 'Messages is unavailable.',
      }),
    );

    expect(ledger.getRecord(message.sourceId)).toBeUndefined();
    ledger.close();
  });
});
