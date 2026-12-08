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
    text: `message ${id}`,
    isFromMe,
    appleDate: null,
    handle,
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
});
