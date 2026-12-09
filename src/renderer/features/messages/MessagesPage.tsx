import { useState } from 'react';
import type { IMessageReadResult } from '../../../shared/contracts/app-api';
import { groupMessagesByConversation } from './message-groups';
import { formatMessageRoute } from './message-route';

interface MessagesPageProps {
  result: IMessageReadResult | null;
  onResultChange: (result: IMessageReadResult) => void;
}

function formatMessageDate(unixMilliseconds: number | null): string {
  if (unixMilliseconds === null) {
    return 'Unknown time';
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(unixMilliseconds));
}

export function MessagesPage({ result, onResultChange }: MessagesPageProps) {
  const [loading, setLoading] = useState(false);

  async function readMessages(): Promise<void> {
    setLoading(true);
    try {
      onResultChange(await window.appBubulia.readPast24HoursMessages());
    } catch (error) {
      onResultChange({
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
            Reads all available local messages from the past 24 hours and saves
            unchunked messages as local text chunks. The source Messages
            database is never modified.
          </p>
        </div>
        <button
          className="messages-read-button"
          type="button"
          onClick={() => void readMessages()}
          disabled={loading}
        >
          {loading ? 'Reading...' : 'Read past 24 hours'}
        </button>
      </div>

      {result?.status === 'connected' && (
        <>
          {result.contactNamesWarning && (
            <p className="message-contact-warning" role="note">
              {result.contactNamesWarning}
            </p>
          )}
          <div className="conversation-groups">
            {result.messages.length === 0 ? (
              <p className="message-empty">No messages were found.</p>
            ) : (
              groupMessagesByConversation(result.messages).map((group) => (
                <details className="conversation-group" key={group.key}>
                  <summary className="conversation-group-heading">
                    <strong>{group.label}</strong>
                    <span>
                      {group.messages.length}{' '}
                      {group.messages.length === 1 ? 'message' : 'messages'}
                    </span>
                  </summary>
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
                </details>
              ))
            )}
          </div>
        </>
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
