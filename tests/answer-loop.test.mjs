import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRequest } from '../analyzer.mjs';
import { mapClientReply, applyClientAnswers } from '../answer-loop.mjs';

test('numbered client answers are mapped and only accepted answers close decisions', () => {
  const review = analyzeRequest('Build a modern website quickly for our bakery.');
  const reply = review.questions.map((_, i) => `${i + 1}. ${i === 0 ? 'Use the style in our existing brand guide.' : `Confirmed answer ${i + 1}.`}`).join('\n');
  const mapped = mapClientReply(reply, review.questions);
  mapped.mappings[1].accepted = false;
  const updated = applyClientAnswers(review, mapped);
  assert.equal(updated.acceptedCount, review.questions.length - 1);
  assert.ok(updated.confirmed.some(x => x.sourceId === 'reply' && x.quote === 'Use the style in our existing brand guide.'));
  assert.ok(updated.brief.includes('[client reply]'));
  assert.ok(updated.missing.length + updated.unclear.length > 0);
  for (const point of updated.confirmed.filter(x => x.sourceId === 'reply')) assert.ok(reply.includes(point.quote));
});

test('tentative and unsupported answers are not silently accepted', () => {
  const review = analyzeRequest('Build a modern website quickly.');
  const mapped = mapClientReply('1. Maybe use a bold style.\n2. 15 January 2027.', review.questions);
  assert.equal(mapped.mappings[0].accepted, false);
  mapped.mappings[0].accepted = true;
  mapped.mappings[0].answer = 'A phrase the client did not say';
  assert.throws(() => applyClientAnswers(review, mapped), /exact phrase/);
});

test('empty reply and non sequential numbered lines remain safe', () => {
  const review = analyzeRequest('Build a modern website quickly.');
  assert.throws(() => mapClientReply('  ', review.questions), /Paste/);
  const mapped = mapClientReply('3. Need a contact form.\n9. Extra detail.', review.questions);
  assert.equal(mapped.mappings[2].answer, 'Need a contact form.');
  assert.deepEqual(mapped.unmatched, ['9. Extra detail.']);
});

test('a dated reply resolves the vague deadline and repeated apply stays stable', () => {
  const review = analyzeRequest('Build a modern website quickly.');
  const index = review.questions.findIndex(x => /exact delivery date/.test(x.text));
  assert.ok(index >= 0);
  const mapped = mapClientReply(`${index + 1}. Deliver by 15 January 2027.`, review.questions);
  const first = applyClientAnswers(review, mapped);
  const second = applyClientAnswers(review, mapped);
  assert.equal(first.confirmed.filter(x => x.label === 'Deadline').length, 1);
  assert.ok(first.brief.includes('Deadline: Deliver by 15 January 2027.'));
  assert.ok(!first.missing.some(x => x.label === 'Delivery date'));
  assert.deepEqual(first.confirmed, second.confirmed);
});

test('a second client reply keeps the first confirmed answer', () => {
  const review = analyzeRequest('Build a modern website quickly.');
  const firstMap = mapClientReply('1. Use our existing brand guide.', review.questions);
  const first = applyClientAnswers(review, firstMap);
  const secondMap = mapClientReply('1. Deliver by 15 January 2027.', first.questions);
  const second = applyClientAnswers(first, secondMap);
  const repeated = applyClientAnswers(second, secondMap);
  assert.ok(second.confirmed.some(x => x.quote === 'Use our existing brand guide.'));
  assert.ok(second.confirmed.some(x => x.quote === 'Deliver by 15 January 2027.'));
  assert.equal(repeated.confirmed.filter(x => x.quote === 'Deliver by 15 January 2027.').length, 1);
  assert.ok(second.replySource.includes('Use our existing brand guide.'));
  assert.ok(second.replySource.includes('Deliver by 15 January 2027.'));
});
