import { describe, expect, it } from 'vitest';
import type { IMessagePreview } from '../../../shared/contracts/app-api';
import { groupMessagesByConversation } from './message-groups';

function message(
  id: number,
  isFromMe: boolean,
  handle: string | null,
): IMessagePreview {
  return {
    id,
    sourceId: `imessage:${id}`,
    text: `message ${id}`,
    isFromMe,
    appleDate: null,
    handle,
    contactName: null,
    chatName: 'Margaret',
    conversationId: 'margaret@example.com',
  };
}

describe('groupMessagesByConversation', () => {
  it('groups incoming and outgoing messages in the same conversation', () => {
    const groups = groupMessagesByConversation([
      message(2, false, 'margaret@example.com'),
      message(1, true, null),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({
      label: 'Margaret',
      messages: [{ id: 2 }, { id: 1 }],
    });
  });

  it('orders messages newest first by timestamp', () => {
    const oldest = {
      ...message(1, true, null),
      appleDate: 1_000,
    };
    const newest = {
      ...message(2, false, 'margaret@example.com'),
      appleDate: 2_000,
    };

    const groups = groupMessagesByConversation([oldest, newest]);

    expect(groups[0]?.messages.map(({ id }) => id)).toEqual([2, 1]);
  });

  it('keeps different conversations in separate groups', () => {
    const otherConversation = {
      ...message(3, false, 'olga@example.com'),
      chatName: 'Olga',
      conversationId: 'olga@example.com',
    };

    expect(
      groupMessagesByConversation([
        message(2, false, 'margaret@example.com'),
        otherConversation,
      ]),
    ).toHaveLength(2);
  });

  it('uses the sender handle when the conversation name is blank', () => {
    const groups = groupMessagesByConversation([
      {
        ...message(1, false, 'margaret@example.com'),
        chatName: '',
      },
    ]);

    expect(groups[0]?.label).toBe('margaret@example.com');
  });

  it('uses the contact name instead of the phone number', () => {
    const groups = groupMessagesByConversation([
      {
        ...message(1, false, '+61410729878'),
        chatName: '+61410729878',
        contactName: 'Olga Wen',
      },
    ]);

    expect(groups[0]?.label).toBe('Olga Wen');
  });

  it('uses a later message name when the first message has no name', () => {
    const groups = groupMessagesByConversation([
      {
        ...message(1, true, null),
        chatName: ' ',
      },
      {
        ...message(2, false, 'margaret@example.com'),
        chatName: '',
      },
    ]);

    expect(groups[0]?.label).toBe('margaret@example.com');
  });
});
