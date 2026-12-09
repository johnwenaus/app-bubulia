import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createAnthropic: vi.fn(),
  generateText: vi.fn(),
  model: vi.fn(),
}));

vi.mock('@ai-sdk/anthropic', () => ({
  createAnthropic: mocks.createAnthropic,
}));

vi.mock('ai', () => ({
  generateText: mocks.generateText,
}));

import { RagAnswerService } from './rag-answer';

describe('Claude answer provider configuration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createAnthropic.mockReturnValue(mocks.model);
    mocks.generateText.mockResolvedValue({
      text: 'Dinner is at six [imessage:123].',
      finishReason: 'stop',
    });
  });

  it('disables adaptive thinking to reserve the output budget for the answer', async () => {
    const service = new RagAnswerService(
      {
        search: vi.fn(async () => ({
          chunks: [
            {
              chunkId: 'imessage:123:hash:0',
              sourceId: 'imessage:123',
              chunkIndex: 0,
              text: 'Dinner is at six.',
              contactName: null,
              messageDateMs: null,
              feedback: null,
            },
          ],
        })),
      },
      { getApiKey: vi.fn(async () => 'saved-key') },
    );

    await expect(service.answer('When is dinner?')).resolves.toMatchObject({
      answer: 'Dinner is at six [imessage:123].',
    });
    expect(mocks.createAnthropic).toHaveBeenCalledWith({ apiKey: 'saved-key' });
    expect(mocks.model).toHaveBeenCalledWith('claude-haiku-5-5');
    expect(mocks.generateText).toHaveBeenCalledWith(
      expect.objectContaining({
        maxOutputTokens: 512,
        providerOptions: {
          anthropic: {
            effort: 'low',
            thinking: { type: 'disabled' },
          },
        },
      }),
    );
  });

  it('reports a filtered response instead of a misleading empty-answer error', async () => {
    mocks.generateText.mockResolvedValue({
      text: '',
      finishReason: 'content-filter',
    });
    const service = new RagAnswerService(
      {
        search: vi.fn(async () => ({
          chunks: [
            {
              chunkId: 'imessage:123:hash:0',
              sourceId: 'imessage:123',
              chunkIndex: 0,
              text: 'Dinner is at six.',
              contactName: null,
              messageDateMs: null,
              feedback: null,
            },
          ],
        })),
      },
      { getApiKey: vi.fn(async () => 'saved-key') },
    );

    await expect(service.answer('When is dinner?')).rejects.toThrow(
      'Claude declined to answer this question.',
    );
  });
});
