import type { IMessagePreview } from '../../../shared/contracts/app-api';

type MessageRouteInput = Pick<
  IMessagePreview,
  'isFromMe' | 'handle' | 'contactName' | 'chatName'
>;

export function formatMessageRoute(message: MessageRouteInput): string {
  const otherParty =
    message.contactName ?? message.chatName ?? message.handle;

  if (message.isFromMe) {
    return `me => ${otherParty ?? 'unknown recipient'}`;
  }

  return `${message.contactName ?? message.handle ?? message.chatName ?? 'unknown sender'} => me`;
}
