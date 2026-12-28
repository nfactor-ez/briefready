import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRequest } from '../analyzer.mjs';
import { buildWaitingPlan } from '../waiting-plan.mjs';

test('waiting plan uses confirmed work and holds tentative requests', () => {
  const review = analyzeRequest('Build a website with a contact form. Maybe add booking. We need it quickly.');
  const plan = buildWaitingPlan(review);
  assert.match(plan.safe.join(' '), /website|contact form/i);
  assert.doesNotMatch(plan.safe.join(' '), /booking/i);
  assert.match(plan.hold, /booking/i);
});

test('waiting plan does not suggest building when nothing is confirmed', () => {
  const plan = buildWaitingPlan(analyzeRequest('We need something modern ASAP.'));
  assert.doesNotMatch(plan.safe.join(' '), /build|deliver/i);
  assert.match(plan.safe.join(' '), /questions/i);
});
