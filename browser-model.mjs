import { reviewWithEmbeddings } from './semantic-review.mjs';

let extractorPromise;

async function getExtractor(progress) {
  if (!extractorPromise) extractorPromise = (async () => {
    const { pipeline } = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2');
    return pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', {
      dtype: 'q8',
      progress_callback: info => {
        if (info.status === 'progress' && Number.isFinite(info.progress)) progress?.(`Loading model · ${Math.round(info.progress)}%`);
        else if (info.status === 'ready') progress?.('Model ready · reviewing the request');
      },
    });
  })().catch(error => { extractorPromise = null; throw error; });
  return extractorPromise;
}

export async function runLocalAIReview(base, progress) {
  progress?.('Loading the on-device model. First use downloads about 23 MB.');
  const extractor = await getExtractor(progress);
  progress?.('Comparing the meaning of each phrase');
  return reviewWithEmbeddings(base, async sentences => {
    const output = await extractor(sentences, { pooling: 'mean', normalize: true });
    return output.tolist();
  });
}
