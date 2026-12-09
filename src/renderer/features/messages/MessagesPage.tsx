import { useState } from 'react';
import {
  IMESSAGE_READ_RANGES,
  isIMessageReadRange,
  type IMessageReadRange,
  type IMessageReadResult,
} from '../../../shared/contracts/app-api';
import { DEMO_MESSAGE_READ_RESULT } from '../../demo/demo-fixtures';
import { groupMessagesByConversation } from './message-groups';
import { formatMessageRoute } from './message-route';

const READ_RANGE_LABELS: Record<IMessageReadRange, string> = {
  'past-24-hours': 'past 24 hours',
  'past-week': 'past week',
  'past-month': 'past month',
};

interface MessagesPageProps {
  demoMode: boolean;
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

export function MessagesPage({
  demoMode,
  result,
  onResultChange,
}: MessagesPageProps) {
  const [loading, setLoading] = useState(false);
  const [readRange, setReadRange] =
    useState<IMessageReadRange>('past-24-hours');

  async function readMessages(): Promise<void> {
    setLoading(true);
    try {
      onResultChange(
        demoMode
          ? DEMO_MESSAGE_READ_RESULT
          : await window.appBubulia.readMessages(readRange),
      );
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
          <h2>Read and index local iMessages.</h2>
          <p>
            Reads messages from the {READ_RANGE_LABELS[readRange]} and saves
            unchunked content locally. The source Messages database is never
            modified.
          </p>
        </div>
        <div className="messages-controls">
          <button
            className="messages-read-button"
            type="button"
            onClick={() => void readMessages()}
            disabled={loading}
            aria-busy={loading}
          >
            {loading && (
              <span className="messages-loading-spinner" aria-hidden="true" />
            )}
            {loading ? `Reading ${READ_RANGE_LABELS[readRange]}...` : 'Read'}
          </button>
          <select
            aria-label="Message time range"
            className="messages-range-select"
            value={readRange}
            onChange={(event) => {
              if (isIMessageReadRange(event.target.value)) {
                setReadRange(event.target.value);
              }
            }}
            disabled={loading}
          >
            {IMESSAGE_READ_RANGES.map((range) => (
              <option key={range} value={range}>
                {READ_RANGE_LABELS[range]}
              </option>
            ))}
          </select>
        </div>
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

      {!result && <span className="feature-badge">Not connected</span>}
    </section>
  );
}
