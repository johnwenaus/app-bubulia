import type { IMessagePreview } from '../../../shared/contracts/app-api';

export interface MessageGroup {
  key: string;
  label: string;
  messages: IMessagePreview[];
}

function nonEmpty(value: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function groupMessagesByConversation(
  messages: IMessagePreview[],
): MessageGroup[] {
  const groups = new Map<string, MessageGroup>();

  for (const message of messages) {
    const conversationId = nonEmpty(message.conversationId);
    const chatName = nonEmpty(message.chatName);
    const handle = nonEmpty(message.handle);
    const key =
      conversationId ??
      chatName ??
      handle ??
      `message-${message.id}`;
    let group = groups.get(key);

    if (!group) {
      group = {
        key,
        label: message.contactName ?? chatName ?? handle ?? '',
        messages: [],
      };
      groups.set(key, group);
    } else if (!group.label) {
      group.label = message.contactName ?? chatName ?? handle ?? '';
    } else if (group.label === chatName && message.contactName) {
      group.label = message.contactName;
    }

    group.messages.push(message);
  }

  return [...groups.values()].map((group) => ({
    ...group,
    label: group.label || 'Unknown participant',
  }));
}
