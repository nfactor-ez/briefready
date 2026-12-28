import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRequest } from '../analyzer.mjs';
import { compareScope } from '../scope-diff.mjs';

test('new requirements and explicit removals are highlighted', () => {
  const agreed = analyzeRequest('Build a 5 page website with booking and a contact form by 30 Dec 2026.');
  const diff = compareScope(agreed, 'Please remove booking and add a gallery. We now need 7 pages by 15 Jan 2027.');
  assert.ok(diff.removed.some(x => x.label === 'booking'));
  assert.ok(diff.added.some(x => x.label === 'gallery'));
  assert.ok(diff.changed.some(x => x.label === 'Page or screen count'));
  assert.ok(diff.changed.some(x => x.label === 'Deadline'));
  for (const item of [...diff.added, ...diff.changed, ...diff.removed]) assert.ok(diff.message.includes(item.after));
});

test('silence is not interpreted as a removal', () => {
  const agreed = analyzeRequest('Build a website with booking and a contact form.');
  const diff = compareScope(agreed, 'Please add a FAQ page to the website.');
  assert.equal(diff.removed.length, 0);
  assert.ok(diff.added.some(x => /FAQ page/i.test(x.label)));
});

test('tentative update stays unresolved and bad input is rejected', () => {
  const agreed = analyzeRequest('Build a website with booking.');
  const diff = compareScope(agreed, 'Maybe add payments to the website in a later phase.');
  assert.ok(diff.unresolved.some(x => /payments/i.test(x.label)));
  assert.ok(!diff.added.some(x => /payments/i.test(x.label)));
  assert.throws(() => compareScope(agreed, 'short'), /at least 12/);
});

test('an agreed exclusion becoming included is a change', () => {
  const agreed = analyzeRequest('Build a website with no login.');
  const diff = compareScope(agreed, 'Please add login to the website now.');
  assert.ok(diff.changed.some(x => x.label === 'login'));
});

test('an explicitly removed custom agreed item is recognized', () => {
  const agreed = { source: 'Approved scope', confirmed: [{ type: 'Feature', label: 'loyalty points', quote: 'loyalty points' }] };
  const diff = compareScope(agreed, 'Please remove loyalty points from the current project.');
  assert.ok(diff.removed.some(x => x.label === 'loyalty points'));
});
