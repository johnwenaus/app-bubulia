import { describe, expect, it } from 'vitest';
import { formatMessageRoute } from './message-route';

describe('formatMessageRoute', () => {
  it('shows the local sender and other participant for outgoing messages', () => {
    expect(
      formatMessageRoute({
        isFromMe: true,
        handle: null,
        contactName: null,
        chatName: 'Olga',
      }),
    ).toBe('me => Olga');
  });

  it('shows the other participant and local recipient for incoming messages', () => {
    expect(
      formatMessageRoute({
        isFromMe: false,
        handle: 'Olga',
        contactName: null,
        chatName: null,
      }),
    ).toBe('Olga => me');
  });

  it('prefers the contact name over the phone number', () => {
    expect(
      formatMessageRoute({
        isFromMe: false,
        handle: '+61410729878',
        contactName: 'Olga Wen',
        chatName: '+61410729878',
      }),
    ).toBe('Olga Wen => me');
  });

  it('uses an explicit fallback when the outgoing recipient is unknown', () => {
    expect(
      formatMessageRoute({
        isFromMe: true,
        handle: null,
        contactName: null,
        chatName: null,
      }),
    ).toBe('me => unknown recipient');
  });
});
