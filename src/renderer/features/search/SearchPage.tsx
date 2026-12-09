import {
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import type {
  IMessageSearchFeedbackVote,
  IRetrievedMessageChunk,
} from '../../../shared/contracts/app-api';
import {
  loadSearchQuery,
  saveSearchQuery,
} from './search-query-storage';
import { MarkdownAnswer } from './MarkdownAnswer';

const FEEDBACK_VOTES: {
  value: IMessageSearchFeedbackVote;
  label: string;
}[] = [
  { value: 'up', label: 'Up · Relevant' },
  { value: 'down', label: 'Down · Not relevant' },
  { value: 'neutral', label: 'Neutral · Somewhat relevant' },
];

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Unable to find an answer.';
}

function getStorageErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Unable to save the search question on this Mac.';
}

function readSavedQuery(): { query: string; error: string | null } {
  try {
    return {
      query: loadSearchQuery(window.localStorage),
      error: null,
    };
  } catch (error) {
    return { query: '', error: getStorageErrorMessage(error) };
  }
}

function formatMessageDate(unixMilliseconds: number | null): string {
  if (unixMilliseconds === null) {
    return 'Unknown date';
  }
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
    new Date(unixMilliseconds),
  );
}

export function SearchPage() {
  const [savedQuery] = useState(readSavedQuery);
  const [query, setQuery] = useState(savedQuery.query);
  const [queryStorageError, setQueryStorageError] = useState(savedQuery.error);
  const [consentToSend, setConsentToSend] = useState(false);
  const [searchedQuery, setSearchedQuery] = useState('');
  const [chunks, setChunks] = useState<IRetrievedMessageChunk[] | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [votingChunkId, setVotingChunkId] = useState<string | null>(null);
  const questionRef = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const textarea = questionRef.current;
    if (!textarea) {
      return;
    }

    textarea.style.height = 'auto';
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, [query]);

  function updateQuery(nextQuery: string): void {
    setQuery(nextQuery);
    try {
      saveSearchQuery(window.localStorage, nextQuery);
      setQueryStorageError(null);
    } catch (error) {
      setQueryStorageError(getStorageErrorMessage(error));
    }
  }

  async function searchMessages(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedQuery = query.trim();
    if (!normalizedQuery || !consentToSend || loading) {
      return;
    }

    setLoading(true);
    setChunks(null);
    setAnswer(null);
    setError(null);
    setVoteError(null);
    setSearchedQuery(normalizedQuery);
    try {
      const result = await window.appBubulia.answerWithClaude(
        normalizedQuery,
        consentToSend,
      );
      setChunks(result.chunks);
      setAnswer(result.answer);
    } catch (searchError) {
      setError(getErrorMessage(searchError));
    } finally {
      setLoading(false);
    }
  }

  async function voteOnResult(
    chunkId: string,
    vote: IMessageSearchFeedbackVote,
  ): Promise<void> {
    setVotingChunkId(chunkId);
    setVoteError(null);
    try {
      await window.appBubulia.voteOnMessageSearchResult(
        searchedQuery,
        chunkId,
        vote,
      );
      setChunks((currentChunks) =>
        currentChunks?.map((chunk) =>
          chunk.chunkId === chunkId ? { ...chunk, feedback: vote } : chunk,
        ) ?? null,
      );
    } catch (voteError) {
      setVoteError(getErrorMessage(voteError));
    } finally {
      setVotingChunkId(null);
    }
  }

  return (
    <section className="search-page">
      <div className="feature-mark search-mark">S</div>
      <p className="eyebrow">MESSAGE SEARCH</p>
      <div className="search-header">
        <h2>Find the details you remember.</h2>
        <p>
          Ask a question to find relevant messages and get a concise answer
          grounded in the saved message evidence.
        </p>
      </div>
      <form className="message-search-form" onSubmit={searchMessages}>
        <label htmlFor="message-search-query">Your question</label>
        <textarea
          id="message-search-query"
          ref={questionRef}
          value={query}
          onChange={(event) => updateQuery(event.target.value)}
          placeholder="What time did we decide to have dinner?"
          maxLength={2_000}
          rows={3}
          disabled={loading}
        />
        <div className="message-search-actions">
          <label className="message-search-consent">
            <input
              type="checkbox"
              checked={consentToSend}
              onChange={(event) => setConsentToSend(event.target.checked)}
              disabled={loading}
            />
            <span>
              I agree to send my question and up to 50 matching message excerpts
              (including sender, date, and source details) to Anthropic to
              generate an answer. API usage may incur charges.
            </span>
          </label>
          <button
            className="messages-read-button"
            type="submit"
            disabled={
              loading || query.trim().length === 0 || !consentToSend
            }
            aria-busy={loading}
          >
            {loading && (
              <span className="messages-loading-spinner" aria-hidden="true" />
            )}
            {loading ? 'Answering question…' : 'Answer My Question'}
          </button>
        </div>
        <p className="message-search-local-note">
          Retrieval and filtering stay on this Mac. Only after you check the
          box and submit are your question and the best matching excerpts sent
          to Claude Haiku 5.5.
        </p>
      </form>

      {queryStorageError && (
        <div className="message-result-error" role="alert">
          <strong>Question won’t persist after restart</strong>
          <p>{queryStorageError}</p>
        </div>
      )}

      {error && (
        <div className="message-result-error" role="alert">
          <strong>Could not find answer</strong>
          <p>{error}</p>
        </div>
      )}

      {chunks !== null && (
        <div className="message-search-results" aria-live="polite">
          {answer !== null && (
            <article className="message-answer">
              <p className="eyebrow">ANSWER · CLAUDE HAIKU 5.5</p>
              <MarkdownAnswer content={answer} />
            </article>
          )}
          <div className="message-search-results-heading">
            <h3>
              {chunks.length === 0
                ? 'Matching messages'
                : 'Evidence sent to Claude'}
            </h3>
            <span>
              {chunks.length} {chunks.length === 1 ? 'result' : 'results'}
            </span>
          </div>
          {chunks.length === 0 ? (
            <p className="message-search-empty">
              No matching messages found. Read messages from the iMessage screen
              to add them to your local index.
            </p>
          ) : (
            <div className="message-search-result-list">
              {chunks.map((chunk) => (
                <article className="message-search-result" key={chunk.chunkId}>
                  <p>{chunk.text}</p>
                  <span>
                    {chunk.contactName ? `From ${chunk.contactName} · ` : ''}
                    {formatMessageDate(chunk.messageDateMs)} · Source{' '}
                    {chunk.sourceId} · Part {chunk.chunkIndex + 1}
                  </span>
                  <div
                    className="message-search-feedback"
                    role="group"
                    aria-label="Rate result relevance"
                  >
                    {FEEDBACK_VOTES.map(({ value, label }) => (
                      <button
                        key={value}
                        type="button"
                        className={`message-search-vote${chunk.feedback === value ? ' selected' : ''}`}
                        aria-pressed={chunk.feedback === value}
                        disabled={votingChunkId !== null}
                        onClick={() => void voteOnResult(chunk.chunkId, value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
      {voteError && (
        <div className="message-result-error" role="alert">
          <strong>Could not save feedback</strong>
          <p>{voteError}</p>
        </div>
      )}
    </section>
  );
}
