import {
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import type {
  IMessageAnswerResult,
  IMessageSearchFeedbackVote,
  IRetrievedMessageChunk,
} from '../../../shared/contracts/app-api';
import {
  loadSearchQuery,
  saveSearchQuery,
} from './search-query-storage';
import { MarkdownAnswer } from './MarkdownAnswer';
import { getDemoAnswer } from '../../demo/demo-fixtures';

const FEEDBACK_VOTES: {
  value: IMessageSearchFeedbackVote;
  label: string;
}[] = [
  { value: 'up', label: 'Up · Relevant' },
  { value: 'down', label: 'Down · Not relevant' },
  { value: 'neutral', label: 'Neutral · Somewhat relevant' },
];

interface MessageChatTurn {
  question: string;
  answer: string;
  chunks: IRetrievedMessageChunk[];
  retrievalQuery: string;
}

interface StreamingMessageChatTurn {
  requestId: string;
  question: string;
  answer: string;
}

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

export function SearchPage({ demoMode }: { demoMode: boolean }) {
  const [savedQuery] = useState(readSavedQuery);
  const [query, setQuery] = useState(savedQuery.query);
  const [queryStorageError, setQueryStorageError] = useState(savedQuery.error);
  const [turns, setTurns] = useState<MessageChatTurn[]>([]);
  const [streamingTurn, setStreamingTurn] =
    useState<StreamingMessageChatTurn | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [votingChunkId, setVotingChunkId] = useState<string | null>(null);
  const messageSearchScrollRef = useRef<HTMLDivElement>(null);
  const questionRef = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const textarea = questionRef.current;
    if (!textarea) {
      return;
    }

    textarea.style.height = 'auto';
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, [query]);

  useLayoutEffect(() => {
    const messageSearchScroll = messageSearchScrollRef.current;
    if (messageSearchScroll) {
      messageSearchScroll.scrollTop = messageSearchScroll.scrollHeight;
    }
  }, [turns.length, streamingTurn?.answer]);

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
    if (!normalizedQuery || loading) {
      return;
    }

    setLoading(true);
    setError(null);
    setVoteError(null);
    let removeTokenListener: (() => void) | undefined;
    try {
      let result: IMessageAnswerResult;
      if (demoMode) {
        result = await new Promise<ReturnType<typeof getDemoAnswer>>(
          (resolve) => {
            window.setTimeout(() => resolve(getDemoAnswer(normalizedQuery)), 1200);
          },
        );
      } else {
        const requestId = crypto.randomUUID();
        setStreamingTurn({ requestId, question: normalizedQuery, answer: '' });
        removeTokenListener = window.appBubulia.onClaudeAnswerToken((token) => {
          if (token.requestId !== requestId) {
            return;
          }
          setStreamingTurn((currentTurn) =>
            currentTurn?.requestId === requestId
              ? { ...currentTurn, answer: currentTurn.answer + token.text }
              : currentTurn,
          );
        });
        result = await window.appBubulia.answerWithClaude(
          normalizedQuery,
          turns.slice(-10).flatMap((turn) => [
            { role: 'user' as const, content: turn.question },
            { role: 'assistant' as const, content: turn.answer },
          ]),
          requestId,
        );
      }
      setTurns((currentTurns) => [
        ...currentTurns,
        {
          question: normalizedQuery,
          answer: result.answer,
          chunks: result.chunks,
          retrievalQuery: result.retrievalQuery,
        },
      ]);
      setStreamingTurn(null);
      updateQuery('');
    } catch (searchError) {
      setStreamingTurn(null);
      setError(getErrorMessage(searchError));
    } finally {
      removeTokenListener?.();
      setLoading(false);
    }
  }

  async function voteOnResult(
    retrievalQuery: string,
    chunkId: string,
    vote: IMessageSearchFeedbackVote,
  ): Promise<void> {
    setVotingChunkId(chunkId);
    setVoteError(null);
    try {
      await window.appBubulia.voteOnMessageSearchResult(
        retrievalQuery,
        chunkId,
        vote,
      );
      setTurns((currentTurns) =>
        currentTurns.map((turn) => ({
          ...turn,
          chunks: turn.chunks.map((chunk) =>
            chunk.chunkId === chunkId ? { ...chunk, feedback: vote } : chunk,
          ),
        })),
      );
    } catch (voteError) {
      setVoteError(getErrorMessage(voteError));
    } finally {
      setVotingChunkId(null);
    }
  }

  const messageSearchForm = (
    <form className="message-search-form" onSubmit={searchMessages}>
      <label htmlFor="message-search-query">
        {turns.length > 0 ? 'Follow-up question' : 'Your question'}
      </label>
      <div className="message-search-composer">
        <textarea
          id="message-search-query"
          ref={questionRef}
          value={query}
          onChange={(event) => updateQuery(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder={
            turns.length > 0
              ? 'Add a detail, constraint, or follow-up…'
              : 'What time did we decide to have dinner?'
          }
          maxLength={2_000}
          rows={3}
          disabled={loading}
        />
        <button
          className="messages-read-button"
          type="submit"
          disabled={loading || query.trim().length === 0}
          aria-busy={loading}
        >
          {loading && (
            <span className="messages-loading-spinner" aria-hidden="true" />
          )}
          {loading ? 'Answering…' : 'Send'}
        </button>
      </div>
      <p className="message-search-local-note">
        {demoMode
          ? 'Synthetic demo data only. No real messages or API key are used.'
          : 'Retrieval stays on this Mac. Sending a message automatically shares it, this chat’s recent context, and up to 50 matching excerpts with Anthropic’s Claude Haiku 5.5. API usage may incur charges.'}
      </p>
    </form>
  );

  const latestTurn = turns[turns.length - 1];
  const evidenceCount = latestTurn?.chunks.length ?? 0;

  return (
    <section className="search-page">
      <div className="message-search-scroll" ref={messageSearchScrollRef}>
        {turns.length > 0 && (
          <div className="message-chat-toolbar">
            <button
              className="message-chat-new"
              type="button"
              disabled={loading}
              onClick={() => {
                setTurns([]);
                setError(null);
                setVoteError(null);
              }}
            >
              New chat
            </button>
          </div>
        )}
        {!demoMode && evidenceCount > 0 && (
          <details className="message-evidence">
            <summary className="message-search-results-heading message-evidence-summary">
              <h3>Evidence sent to Claude</h3>
              <span>
                {evidenceCount} {evidenceCount === 1 ? 'result' : 'results'}
              </span>
            </summary>
            {latestTurn?.chunks.map((chunk) => (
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
                      onClick={() =>
                        void voteOnResult(
                          latestTurn.retrievalQuery,
                          chunk.chunkId,
                          value,
                        )
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </article>
            ))}
          </details>
        )}
        {(turns.length > 0 || streamingTurn !== null) && (
          <div
            className="message-chat-transcript"
            role="log"
            aria-label="Conversation"
            aria-live="polite"
          >
            {turns.map((turn, turnIndex) => (
              <article
                className="message-chat-turn"
                key={`${turnIndex}-${turn.question}`}
              >
                <div className="message-chat-user">
                  <span>You</span>
                  <p>{turn.question}</p>
                </div>
                <article className="message-answer">
                  <p className="eyebrow">ANSWER · CLAUDE HAIKU 5.5</p>
                  <MarkdownAnswer content={turn.answer} />
                </article>
                {turn.chunks.length === 0 && (
                  <p className="message-search-empty">
                    No matching messages found. Read messages from the iMessage
                    screen to add them to your local index.
                  </p>
                )}
              </article>
            ))}
            {streamingTurn && (
              <article className="message-chat-turn">
                <div className="message-chat-user">
                  <span>You</span>
                  <p>{streamingTurn.question}</p>
                </div>
                <article className="message-answer message-answer-streaming">
                  <p className="eyebrow">ANSWER · CLAUDE HAIKU 5.5</p>
                  {streamingTurn.answer ? (
                    <MarkdownAnswer content={streamingTurn.answer} />
                  ) : (
                    <p className="message-answer-waiting">Thinking…</p>
                  )}
                </article>
              </article>
            )}
          </div>
        )}

        {queryStorageError && (
          <div className="message-result-error" role="alert">
            <strong>Question won’t persist after restart</strong>
            <p>{queryStorageError}</p>
          </div>
        )}

        {error && (
          <div className="message-result-error" role="alert">
            <strong>Could not answer</strong>
            <p>{error}</p>
          </div>
        )}

        {voteError && (
          <div className="message-result-error" role="alert">
            <strong>Could not save feedback</strong>
            <p>{voteError}</p>
          </div>
        )}
      </div>
      <div className="message-search-dock">{messageSearchForm}</div>
    </section>
  );
}
