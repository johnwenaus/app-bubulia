import { mkdirSync } from 'node:fs';

export const MESSAGE_EMBEDDING_MODEL = 'Xenova/all-MiniLM-L6-v2';
export const MESSAGE_EMBEDDING_DIMENSIONS = 384;

export interface MessageEmbedder {
  embed(texts: string[]): Promise<number[][]>;
}

async function loadFeatureExtractionPipeline(cacheDirectory: string) {
  const { env, pipeline } = await import('@huggingface/transformers');
  env.cacheDir = cacheDirectory;
  return pipeline('feature-extraction', MESSAGE_EMBEDDING_MODEL);
}

type FeatureExtractionPipeline = Awaited<
  ReturnType<typeof loadFeatureExtractionPipeline>
>;

export function createLocalMessageEmbedder(
  cacheDirectory: string,
): MessageEmbedder {
  let pipelinePromise: Promise<FeatureExtractionPipeline> | undefined;

  return {
    async embed(texts) {
      if (texts.length === 0) {
        return [];
      }

      mkdirSync(cacheDirectory, { recursive: true });
      pipelinePromise ??= loadFeatureExtractionPipeline(cacheDirectory);

      let extractor: FeatureExtractionPipeline;
      try {
        extractor = await pipelinePromise;
      } catch (error) {
        pipelinePromise = undefined;
        throw error;
      }

      const output = await extractor(texts, {
        pooling: 'mean',
        normalize: true,
      });

      try {
        const [rowCount, dimensions] = output.dims;
        if (
          rowCount !== texts.length ||
          dimensions !== MESSAGE_EMBEDDING_DIMENSIONS ||
          output.data.length !== rowCount * dimensions
        ) {
          throw new Error('The embedding model returned an unexpected shape.');
        }

        const values = Array.from(output.data, Number);
        return Array.from({ length: rowCount }, (_, index) =>
          values.slice(index * dimensions, (index + 1) * dimensions),
        );
      } finally {
        output.dispose();
      }
    },
  };
}
