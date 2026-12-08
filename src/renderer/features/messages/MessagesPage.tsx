import { useState } from 'react';
import type { IMessageReadResult } from '../../../shared/contracts/app-api';
import { groupMessagesByConversation } from './message-groups';
import { formatMessageRoute } from './message-route';

function formatMessageDate(unixMilliseconds: number | null): string {
  if (unixMilliseconds === null) {
    return 'Unknown time';
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(unixMilliseconds));
}

export function MessagesPage() {
  const [result, setResult] = useState<IMessageReadResult | null>(null);
  const [loading, setLoading] = useState(false);

  async function readMessages(): Promise<void> {
    setLoading(true);
    try {
      setResult(await window.appBubulia.readRecentMessages(25));
    } catch (error) {
      setResult({
        status: 'unavailable',
        messages: [],
        error: error instanceof Error ? error.message : 'Unable to read Messages.',
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="messages-page">
      <div className="feature-mark">M</div>
      <p className="eyebrow">MESSAGE CONNECTION</p>
      <div className="messages-header">
        <div>
          <h2>Read a private iMessage preview.</h2>
          <p>
            This spike reads the latest 25 local rows only. It does not send,
            modify, or store messages.
          </p>
        </div>
        <button
          className="messages-read-button"
          type="button"
          onClick={() => void readMessages()}
          disabled={loading}
        >
          {loading ? 'Reading...' : 'Read recent messages'}
        </button>
      </div>

      {result?.status === 'connected' && (
        <div className="conversation-groups" role="status">
          {result.messages.length === 0 ? (
            <p className="message-empty">No messages were found.</p>
          ) : (
            groupMessagesByConversation(result.messages).map((group) => (
              <section className="conversation-group" key={group.key}>
                <header className="conversation-group-heading">
                  <strong>{group.label}</strong>
                  <span>
                    {group.messages.length}{' '}
                    {group.messages.length === 1 ? 'message' : 'messages'}
                  </span>
                </header>
                <div className="message-preview-list">
                  {group.messages.map((message) => (
                    <article className="message-preview" key={message.id}>
                      <div className="message-preview-meta">
                        <strong>{formatMessageRoute(message)}</strong>
                        <time>{formatMessageDate(message.appleDate)}</time>
                      </div>
                      <p>{message.text ?? '(No text content)'}</p>
                    </article>
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      )}

      {result && result.status !== 'connected' && (
        <div className="message-result-error" role="alert">
          <strong>
            {result.status === 'permission_denied'
              ? 'Permission needed'
              : result.status === 'not_found'
                ? 'iMessage database not found'
                : 'Could not read Messages'}
          </strong>
          <p>{result.error}</p>
        </div>
      )}

      {!result && (
        <span className="feature-badge">Not connected</span>
      )}
    </section>
  );
}
