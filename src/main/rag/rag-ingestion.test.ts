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
  it('chunks manual and scheduled 24-hour reads idempotently', async () => {
    const ledger = new MessageProcessingLedger(':memory:');
    const readPast24Hours = vi.fn().mockResolvedValue(connectedResult);
    const chunk = vi.fn(chunkMessages);
    const service = new RagIngestionService(ledger, chunk);

    await service.ingest(readPast24Hours);
    await service.ingest(readPast24Hours);

    expect(readPast24Hours).toHaveBeenCalledTimes(2);
    expect(chunk).toHaveBeenCalledTimes(1);
    expect(chunk).toHaveBeenCalledWith([message]);
    expect(ledger.getRecord(message.sourceId)?.chunkedAtMs).not.toBeNull();
    expect(ledger.getMessageChunks(message.sourceId)).toHaveLength(1);
    expect(ledger.getMessageChunks(message.sourceId)[0]?.text).toBe(message.text);
    ledger.close();
  });

  it('does not record or chunk messages when the source read fails', async () => {
    const ledger = new MessageProcessingLedger(':memory:');
    const service = new RagIngestionService(ledger);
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
