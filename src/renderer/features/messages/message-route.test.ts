import { describe, expect, it } from 'vitest';
import { formatMessageRoute } from './message-route';

describe('formatMessageRoute', () => {
  it('shows the local sender and other participant for outgoing messages', () => {
    expect(
      formatMessageRoute({
        isFromMe: true,
        handle: null,
        chatName: 'Olga',
      }),
    ).toBe('me => Olga');
  });

  it('shows the other participant and local recipient for incoming messages', () => {
    expect(
      formatMessageRoute({
        isFromMe: false,
        handle: 'Olga',
        chatName: null,
      }),
    ).toBe('Olga => me');
  });

  it('uses an explicit fallback when the outgoing recipient is unknown', () => {
    expect(
      formatMessageRoute({
        isFromMe: true,
        handle: null,
        chatName: null,
      }),
    ).toBe('me => unknown recipient');
  });
});
