import { describe, expect, it } from 'vitest';
import type { IMessagePreview } from '../../shared/contracts/app-api';
import { chunkMessages, MAX_CHUNK_CHARACTERS } from './message-chunker';

function createMessage(text: string | null): IMessagePreview {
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

describe('chunkMessages', () => {
  it('creates a chunk for messages without text', () => {
    expect(chunkMessages([createMessage(null)])).toEqual([
      { sourceId: 'imessage:123', chunkIndex: 0, text: '' },
    ]);
  });

  it('splits long messages in order without losing text', () => {
    const text = 'message contents '.repeat(100);
    const chunks = chunkMessages([createMessage(text)]);

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.map((chunk) => chunk.text).join('')).toBe(text);
    expect(
      chunks.every(
        (chunk) => Array.from(chunk.text).length <= MAX_CHUNK_CHARACTERS,
      ),
    ).toBe(true);
    expect(chunks.map((chunk) => chunk.chunkIndex)).toEqual(
      chunks.map((_, index) => index),
    );
  });
});
