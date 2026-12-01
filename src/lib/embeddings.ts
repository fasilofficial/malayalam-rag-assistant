import { pipeline, env } from "@huggingface/transformers";
import { getConfig } from "./config";

// Allow local cache in .cache or writable /tmp on Vercel
env.allowLocalModels = true;
if (process.env.VERCEL === "1") {
  env.cacheDir = "/tmp/.transformers_cache";
}

type FeatureExtractionPipeline = (
  texts: string | string[],
  options?: { pooling?: "mean" | "cls" | "none"; normalize?: boolean }
) => Promise<{ tolist: () => number[][] }>;

const globalForEmbedder = globalThis as unknown as {
  __embedderPromise?: Promise<FeatureExtractionPipeline>;
  __embedderModelName?: string;
};

async function getEmbedder(): Promise<FeatureExtractionPipeline> {
  const config = getConfig();

  if (
    globalForEmbedder.__embedderPromise &&
    globalForEmbedder.__embedderModelName === config.embeddingModel
  ) {
    return globalForEmbedder.__embedderPromise;
  }

  globalForEmbedder.__embedderModelName = config.embeddingModel;
  globalForEmbedder.__embedderPromise = (async () => {
    const extractor = await pipeline(
      "feature-extraction",
      config.embeddingModel,
      { dtype: "q8" }
    );
    return extractor as unknown as FeatureExtractionPipeline;
  })();

  return globalForEmbedder.__embedderPromise;
}

export async function embedPassages(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const config = getConfig();
  const embedder = await getEmbedder();

  const isE5 = config.embeddingModel.toLowerCase().includes("e5");
  const prefixed = isE5 ? texts.map((t) => `passage: ${t}`) : texts;

  const results: number[][] = [];
  const batchSize = 16;

  for (let i = 0; i < prefixed.length; i += batchSize) {
    const batch = prefixed.slice(i, i + batchSize);
    const output = await embedder(batch, {
      pooling: "mean",
      normalize: true,
    });
    const list = output.tolist();
    results.push(...list);
  }

  return results;
}

export async function embedQuery(query: string): Promise<number[]> {
  const config = getConfig();
  const embedder = await getEmbedder();

  const isE5 = config.embeddingModel.toLowerCase().includes("e5");
  const prefixed = isE5 ? `query: ${query}` : query;

  const output = await embedder([prefixed], {
    pooling: "mean",
    normalize: true,
  });
  const list = output.tolist();
  return list[0];
}
