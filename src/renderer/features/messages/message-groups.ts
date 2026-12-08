import type { IMessagePreview } from '../../../shared/contracts/app-api';

export interface MessageGroup {
  key: string;
  label: string;
  messages: IMessagePreview[];
}

export function groupMessagesByConversation(
  messages: IMessagePreview[],
): MessageGroup[] {
  const groups = new Map<string, MessageGroup>();

  for (const message of messages) {
    const key =
      message.conversationId ??
      message.chatName ??
      message.handle ??
      `message-${message.id}`;
    let group = groups.get(key);

    if (!group) {
      group = {
        key,
        label: message.chatName ?? message.handle ?? 'Unknown conversation',
        messages: [],
      };
      groups.set(key, group);
    }

    group.messages.push(message);
  }

  return [...groups.values()];
}
