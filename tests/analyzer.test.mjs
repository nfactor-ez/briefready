import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRequest } from '../analyzer.mjs';

test('vague website request preserves evidence and leaves decisions open', () => {
  const input = 'Build a modern website quickly.';
  const result = analyzeRequest(input);
  assert.equal(result.source, input);
  assert.ok(result.confirmed.some(x => x.label === 'website' && x.quote === 'website'));
  assert.ok(result.unclear.some(x => x.quote === 'modern'));
  assert.ok(result.unclear.some(x => x.quote === 'quickly'));
  assert.ok(result.unclear.find(x => x.quote === 'modern').choices.length >= 2);
  assert.ok(!result.brief.includes('A minimal layout'));
  assert.ok(result.missing.some(x => x.label === 'Pages or screens'));
  assert.ok(result.brief.includes('To be confirmed'));
  assert.ok(result.checklist.some(x => x.text === 'Deliver website'));
});

test('tentative feature stays out of confirmed brief and checklist', () => {
  const result = analyzeRequest('Please build a website. Maybe add booking. I can provide the logo.');
  assert.ok(result.unclear.some(x => x.label === 'booking'));
  assert.ok(!result.confirmed.some(x => x.label === 'booking'));
  assert.ok(!result.brief.split('Open decisions')[0].includes('• booking'));
  assert.ok(!result.checklist.some(x => x.text.includes('booking')));
  assert.ok(result.confirmed.some(x => x.label === 'Client-provided materials'));
  assert.ok(!result.checklist.some(x => x.text === 'Deliver logo'));
  assert.ok(result.questions.some(x => x.text.includes('booking')));
});

test('client-provided assets are not mistaken for deliverables', () => {
  const result = analyzeRequest('Build a website with online ordering. I can provide the logo and photos.');
  assert.ok(result.confirmed.some(x => x.label === 'online ordering'));
  assert.ok(result.checklist.some(x => x.text === 'Deliver website'));
  assert.ok(!result.checklist.some(x => x.text === 'Deliver logo'));
  const ready = analyzeRequest('We need a private member portal. We have the logo and member list ready.');
  assert.ok(!ready.checklist.some(x => x.text === 'Deliver logo'));
});

test('named pages enter the deliverables checklist', () => {
  const result = analyzeRequest('Please build a website with an online ordering page and a contact page.');
  assert.ok(result.checklist.some(x => x.text === 'Deliver online ordering page'));
  assert.ok(result.checklist.some(x => x.text === 'Deliver contact page'));
});

test('stated audience enters the brief with evidence', () => {
  const result = analyzeRequest('Build a website for small businesses.');
  assert.ok(result.confirmed.some(x => x.label === 'Target audience' && x.quote === 'for small businesses'));
  assert.ok(result.brief.includes('Audience: for small businesses'));
  assert.ok(!result.missing.some(x => x.label === 'Target audience'));
});

test('excluded features keep the negation in their evidence', () => {
  const result = analyzeRequest('Build a website with no login.');
  assert.ok(result.confirmed.some(x => x.label === 'No login' && x.quote.includes('no login')));
  assert.ok(!result.confirmed.some(x => x.label === 'login'));
});

test('a longer exclusion does not become a requested feature', () => {
  const result = analyzeRequest('Build a clinic website with a contact form. Do not include online payments.');
  assert.ok(result.confirmed.some(x => x.label === 'No payments' && x.quote === 'Do not include online payments.'));
  assert.ok(!result.confirmed.some(x => x.label === 'payments'));
  const contrast = analyzeRequest('Build a website with no login but include payments.');
  assert.ok(contrast.confirmed.some(x => x.label === 'No login'));
  assert.ok(contrast.confirmed.some(x => x.label === 'payments'));
});

test('video editing request identifies outputs, duration, format, and source owner', () => {
  const result = analyzeRequest('Please edit a 60-second product video and three 15-second social clips. Add captions and export MP4 files. We will provide the raw footage.');
  assert.ok(result.checklist.some(x => x.text === 'Deliver video'));
  assert.ok(result.checklist.some(x => x.text === 'Deliver clips'));
  assert.ok(result.confirmed.some(x => x.label === 'Output quantity' && x.quote.includes('three 15-second social clips')));
  assert.ok(result.confirmed.some(x => x.label === 'Length or duration'));
  assert.ok(result.confirmed.some(x => x.label === 'File format' && x.quote === 'MP4'));
  assert.ok(result.confirmed.some(x => x.label === 'Client-provided materials'));
});

test('design, writing, and presentation requests produce non-website deliverables', () => {
  const design = analyzeRequest('We need a logo and a two-page brand guide. Deliver SVG and PNG files.');
  assert.ok(design.checklist.some(x => x.text === 'Deliver logo'));
  assert.ok(design.checklist.some(x => x.text === 'Deliver brand guide'));
  assert.ok(design.confirmed.some(x => x.label === 'File format' && x.quote === 'SVG and PNG'));
  const writing = analyzeRequest('Please write four 800-word blog articles with two revision rounds.');
  assert.ok(writing.checklist.some(x => x.text === 'Deliver blog articles'));
  assert.ok(!writing.confirmed.some(x => x.type === 'Feature' && x.label === 'blog'));
  assert.ok(writing.confirmed.some(x => x.label === 'Output quantity'));
  assert.ok(writing.confirmed.some(x => x.label === 'Revision rounds'));
  const deck = analyzeRequest('Design a 12-slide investor pitch deck and deliver a PDF.');
  assert.ok(deck.checklist.some(x => x.text === 'Deliver presentation'));
  assert.ok(deck.confirmed.some(x => x.label === 'Slide count' && x.quote === '12-slide'));
});

test('unusual directly requested outputs still become evidence-backed deliverables', () => {
  const result = analyzeRequest('Make a 3D Blender model of a mascot joke.');
  assert.ok(result.confirmed.some(x => x.type === 'Deliverable' && x.quote === 'Make a 3D Blender model of a mascot joke'));
  assert.ok(result.checklist.some(x => x.text.includes('3D Blender model')));
});

test('all cited phrases are exact substrings and missing points have no citation', () => {
  const result = analyzeRequest('We need a 5 page website with a contact form by 30 Dec 2026. The budget is ₹45,000.');
  for (const item of [...result.confirmed, ...result.unclear]) assert.ok(result.source.includes(item.quote), `${item.label} has invalid evidence`);
  for (const item of result.missing) assert.equal(item.quote, null);
  assert.ok(result.confirmed.some(x => x.type === 'Date'));
  assert.ok(result.confirmed.some(x => x.label === 'Budget'));
  assert.ok(!result.missing.some(x => x.label === 'Pages or screens'));
});

test('empty and oversized requests are rejected', () => {
  assert.throws(() => analyzeRequest('hello'), /at least 12/);
  assert.throws(() => analyzeRequest('x'.repeat(12001)), /too long/);
});
