import { describe, expect, it, vi } from 'vitest';
import type {
  IMessageChatMessage,
  IRetrievedMessageChunk,
} from '../../shared/contracts/app-api';
import { RagAnswerService } from './rag-answer';

function createChunk(index: number): IRetrievedMessageChunk {
  return {
    chunkId: `imessage:${index}:hash:0`,
    sourceId: `imessage:${index}`,
    chunkIndex: 0,
    text: `Evidence ${index}`,
    contactName: null,
    messageDateMs: null,
    feedback: null,
  };
}

describe('RagAnswerService', () => {
  it('sends only the 50 top-ranked excerpts and returns answer evidence', async () => {
    const chunks = Array.from({ length: 60 }, (_, index) =>
      createChunk(index + 1),
    );
    const retrieval = { search: vi.fn(async () => ({ chunks })) };
    const apiKeyStore = { getApiKey: vi.fn(async () => 'saved-key') };
    const generateAnswer = vi.fn(
      async (
        _apiKey: string,
        _query: string,
        evidence: IRetrievedMessageChunk[],
        _history: IMessageChatMessage[],
        onToken?: (text: string) => void,
      ) => {
        const answer = 'Dinner is at six [imessage:1].';
        onToken?.(answer);
        return answer;
      },
    );
    const service = new RagAnswerService(
      retrieval,
      apiKeyStore,
      generateAnswer,
    );

    const onToken = vi.fn();
    await expect(
      service.answer('When is dinner?', [], onToken),
    ).resolves.toEqual({
      answer: 'Dinner is at six [imessage:1].',
      chunks: chunks.slice(0, 50),
      retrievalQuery: 'When is dinner?',
    });
    expect(onToken).toHaveBeenCalledWith('Dinner is at six [imessage:1].');
    expect(generateAnswer).toHaveBeenCalledWith(
      'saved-key',
      'When is dinner?',
      chunks.slice(0, 50),
      [],
      onToken,
    );
  });

  it('uses recent user messages to retrieve evidence for follow-up questions', async () => {
    const history: IMessageChatMessage[] = [
      { role: 'user', content: 'When did we decide to have dinner?' },
      { role: 'assistant', content: 'At six [imessage:1].' },
    ];
    const chunks = [createChunk(1)];
    const retrieval = { search: vi.fn(async () => ({ chunks })) };
    const generateAnswer = vi.fn(async () => 'Friday at six [imessage:1].');
    const service = new RagAnswerService(
      retrieval,
      { getApiKey: vi.fn(async () => 'saved-key') },
      generateAnswer,
    );

    await expect(
      service.answer('What about Friday?', history),
    ).resolves.toEqual({
      answer: 'Friday at six [imessage:1].',
      chunks,
      retrievalQuery:
        'When did we decide to have dinner?\nWhat about Friday?',
    });
    expect(retrieval.search).toHaveBeenCalledWith(
      'When did we decide to have dinner?\nWhat about Friday?',
    );
    expect(generateAnswer).toHaveBeenCalledWith(
      'saved-key',
      'What about Friday?',
      chunks,
      history,
      undefined,
    );
  });

  it('does not call Claude when retrieval has no evidence', async () => {
    const generateAnswer = vi.fn(async () => 'should not be called');
    const apiKeyStore = { getApiKey: vi.fn(async () => 'saved-key') };
    const service = new RagAnswerService(
      { search: vi.fn(async () => ({ chunks: [] })) },
      apiKeyStore,
      generateAnswer,
    );

    await expect(service.answer('When is dinner?')).resolves.toEqual({
      answer: 'No relevant messages were found in your local archive.',
      chunks: [],
      retrievalQuery: 'When is dinner?',
    });
    expect(apiKeyStore.getApiKey).not.toHaveBeenCalled();
    expect(generateAnswer).not.toHaveBeenCalled();
  });

  it('requires a saved key before sending evidence', async () => {
    const generateAnswer = vi.fn(async () => 'should not be called');
    const service = new RagAnswerService(
      { search: vi.fn(async () => ({ chunks: [createChunk(1)] })) },
      { getApiKey: vi.fn(async () => null) },
      generateAnswer,
    );

    await expect(service.answer('When is dinner?')).rejects.toThrow(
      'Save a Claude API key in Settings',
    );
    expect(generateAnswer).not.toHaveBeenCalled();
  });

  it('surfaces provider errors and rejects empty generated answers', async () => {
    const retrieval = {
      search: vi.fn(async () => ({ chunks: [createChunk(1)] })),
    };
    const apiKeyStore = { getApiKey: vi.fn(async () => 'saved-key') };
    const providerFailure = new RagAnswerService(
      retrieval,
      apiKeyStore,
      vi.fn(async () => {
        throw new Error('Anthropic request failed.');
      }),
    );
    const emptyResponse = new RagAnswerService(
      retrieval,
      apiKeyStore,
      vi.fn(async () => '  '),
    );

    await expect(providerFailure.answer('Question?')).rejects.toThrow(
      'Anthropic request failed.',
    );
    await expect(emptyResponse.answer('Question?')).rejects.toThrow(
      'Claude returned an empty answer.',
    );
  });
});
