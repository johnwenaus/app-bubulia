import {
  isMessageSearchFeedbackVote,
  isMessageSearchQuery,
  type IMessageReadRange,
  type IMessageReadResult,
  type IMessageSearchFeedbackVote,
  type IMessageSearchResult,
  type IRetrievedMessageChunk,
} from '../../shared/contracts/app-api';
import { MESSAGE_EMBEDDING_DIMENSIONS } from './message-embedder';
import type { MessageEmbedder } from './message-embedder';
import type { MessageSearchStore } from './lancedb-message-store';
import { MessageProcessingLedger } from './message-processing-ledger';
import { parseMessageSearchQuery } from './message-search-query';

const RETRIEVAL_RESULT_LIMIT = 200;
const RETRIEVAL_CANDIDATE_LIMIT = 200;
const RECIPROCAL_RANK_CONSTANT = 60;

type MessageRefreshFunction = (
  range: IMessageReadRange,
) => Promise<IMessageReadResult>;

interface RankedChunk {
  chunk: IRetrievedMessageChunk;
  score: number;
}

function addRankedResults(
  results: Map<string, RankedChunk>,
  chunks: IRetrievedMessageChunk[],
): void {
  chunks.forEach((result, index) => {
    const chunk: IRetrievedMessageChunk = {
      chunkId: result.chunkId,
      sourceId: result.sourceId,
      chunkIndex: result.chunkIndex,
      text: result.text,
      contactName: result.contactName,
      messageDateMs: result.messageDateMs,
      feedback: result.feedback,
    };
    const contribution = 1 / (RECIPROCAL_RANK_CONSTANT + index + 1);
    const existing = results.get(chunk.chunkId);
    if (existing) {
      existing.score += contribution;
      existing.chunk = {
        ...existing.chunk,
        ...chunk,
        contactName: chunk.contactName ?? existing.chunk.contactName,
        messageDateMs: chunk.messageDateMs ?? existing.chunk.messageDateMs,
      };
    } else {
      results.set(chunk.chunkId, { chunk, score: contribution });
    }
  });
}

export class RagRetrievalService {
  constructor(
    private readonly embedder: MessageEmbedder,
    private readonly vectorStore: MessageSearchStore,
    private readonly ledger: MessageProcessingLedger,
    private readonly refreshMessages?: MessageRefreshFunction,
  ) {}

  async search(query: string): Promise<IMessageSearchResult> {
    if (!isMessageSearchQuery(query)) {
      throw new TypeError('Enter a question of 2,000 characters or fewer.');
    }

    let plan = parseMessageSearchQuery(
      query,
      Date.now(),
      this.ledger.getSearchContactNames(),
    );
    if (plan.refreshRange && this.refreshMessages) {
      const readResult = await this.refreshMessages(plan.refreshRange);
      if (readResult.status !== 'connected') {
        throw new Error(
          readResult.error ??
            'Could not refresh local messages for metadata-aware search.',
        );
      }
      plan = parseMessageSearchQuery(
        query,
        Date.now(),
        this.ledger.getSearchContactNames(),
      );
    }

    const filters = {
      ...(plan.afterMs === undefined ? {} : { afterMs: plan.afterMs }),
      ...(plan.beforeMs === undefined ? {} : { beforeMs: plan.beforeMs }),
      ...(plan.contactNames.length === 0
        ? {}
        : { contactNames: plan.contactNames }),
    };
    const hasFilters =
      plan.afterMs !== undefined || plan.contactNames.length > 0;
    const sourceIds = hasFilters
      ? this.ledger.findSearchSourceIds(filters)
      : undefined;
    if (sourceIds?.length === 0) {
      return { chunks: [] };
    }

    const rankedResults = new Map<string, RankedChunk>();
    if (await this.vectorStore.hasMessageChunks()) {
      const vectors = await this.embedder.embed([query.trim()]);
      const vector = vectors[0];
      if (
        vectors.length !== 1 ||
        vector === undefined ||
        vector.length !== MESSAGE_EMBEDDING_DIMENSIONS ||
        !vector.every(Number.isFinite)
      ) {
        throw new Error('The embedding model returned an invalid query vector.');
      }

      const semanticResults = await this.vectorStore.searchMessageChunks(
        vector,
        RETRIEVAL_CANDIDATE_LIMIT,
        sourceIds,
      );
      addRankedResults(rankedResults, semanticResults);
    }

    const keywordResults = this.ledger.searchKeywordMessageChunks(
      plan.terms,
      filters,
      RETRIEVAL_CANDIDATE_LIMIT,
    );
    addRankedResults(rankedResults, keywordResults);

    const seenSourceIds = new Set<string>();
    const candidates = [...rankedResults.values()]
      .sort((left, right) => right.score - left.score)
      .filter(({ chunk }) => {
        if (seenSourceIds.has(chunk.sourceId)) {
          return false;
        }
        seenSourceIds.add(chunk.sourceId);
        return true;
      })
      .slice(0, RETRIEVAL_RESULT_LIMIT)
      .map(({ chunk }) => chunk);
    const metadata = this.ledger.getMessageSearchMetadata(
      [...new Set(candidates.map((chunk) => chunk.sourceId))],
    );
    const feedback = this.ledger.getMessageSearchFeedback(
      query,
      candidates.map((chunk) => chunk.chunkId),
    );

    return {
      chunks: candidates.map((chunk) => ({
        ...chunk,
        contactName:
          chunk.contactName ??
          metadata.get(chunk.sourceId)?.contactName ??
          null,
        messageDateMs:
          chunk.messageDateMs ??
          metadata.get(chunk.sourceId)?.messageDateMs ??
          null,
        feedback: feedback.get(chunk.chunkId) ?? null,
      })),
    };
  }

  vote(
    query: string,
    chunkId: string,
    vote: IMessageSearchFeedbackVote,
  ): void {
    if (!isMessageSearchQuery(query)) {
      throw new TypeError('Enter a question of 2,000 characters or fewer.');
    }
    if (
      typeof chunkId !== 'string' ||
      chunkId.trim().length === 0 ||
      chunkId.length > 512
    ) {
      throw new TypeError('Invalid message search result.');
    }
    if (!isMessageSearchFeedbackVote(vote)) {
      throw new TypeError('Invalid message search feedback vote.');
    }

    this.ledger.recordMessageSearchFeedback(query, chunkId, vote);
  }
}
