import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRequest } from '../analyzer.mjs';
import { reviewWithEmbeddings } from '../semantic-review.mjs';

test('model suggestion retains an exact quote and rebuilds outputs', async () => {
  const base = analyzeRequest('We need a private member portal for the local chess club.');
  const reviewed = await reviewWithEmbeddings(base, async sentences => sentences.map((_, i) => i === 0 || i === 2 ? [1, 0] : [0, 1]));
  assert.ok(reviewed.modelSuggestions >= 1);
  for (const point of [...reviewed.confirmed, ...reviewed.unclear]) assert.ok(reviewed.source.includes(point.quote));
});

test('an uncertain model suggestion never enters confirmed details', async () => {
  const base = analyzeRequest('Maybe we could include a partner portal for our vendors.');
  const reviewed = await reviewWithEmbeddings(base, async sentences => sentences.map((_, i) => i === 0 || i === 2 ? [1, 0] : [0, 1]));
  assert.ok(!reviewed.confirmed.some(x => x.modelSuggested));
});

test('model similarity cannot turn client materials or a budget into deliverables', async () => {
  const base = analyzeRequest('Build a clinic website. We will provide the photos. Our budget is ₹60,000, and we need the site by 28 February 2027.');
  const reviewed = await reviewWithEmbeddings(base, async sentences => sentences.map(() => [1, 0]));
  assert.ok(!reviewed.confirmed.some(x => x.modelSuggested && /photos|budget/i.test(x.label)));
  assert.ok(!reviewed.checklist.some(x => /photos|budget/i.test(x.text)));
});
