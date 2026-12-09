import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockedEnv, mockedPipeline } = vi.hoisted(() => ({
  mockedEnv: { cacheDir: null as string | null },
  mockedPipeline: vi.fn(),
}));

vi.mock('@huggingface/transformers', () => ({
  env: mockedEnv,
  pipeline: mockedPipeline,
}));

import { createLocalMessageEmbedder } from './message-embedder';

describe('createLocalMessageEmbedder', () => {
  beforeEach(() => {
    mockedPipeline.mockReset();
    mockedEnv.cacheDir = null;
  });

  it('retries loading the model after a failed download', async () => {
    const extractor = vi.fn(async (texts: string[]) => ({
      dims: [texts.length, 384],
      data: new Float32Array(texts.length * 384).fill(0.1),
      dispose: vi.fn(),
    }));
    mockedPipeline
      .mockRejectedValueOnce(new Error('Model download failed.'))
      .mockResolvedValueOnce(extractor);

    const embedder = createLocalMessageEmbedder('/tmp');

    await expect(embedder.embed(['Dinner at 6?'])).rejects.toThrow(
      'Model download failed.',
    );
    const vectors = await embedder.embed(['Dinner at 6?']);

    expect(mockedPipeline).toHaveBeenCalledTimes(2);
    expect(mockedEnv.cacheDir).toBe('/tmp');
    expect(extractor).toHaveBeenCalledWith(['Dinner at 6?'], {
      pooling: 'mean',
      normalize: true,
    });
    expect(vectors).toHaveLength(1);
    expect(vectors[0]).toHaveLength(384);
  });
});
