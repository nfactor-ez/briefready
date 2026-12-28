import { analyzeRequest } from './analyzer.mjs';

const CHANGEABLE = new Set(['Date', 'Scope', 'Constraint', 'Audience', 'Responsibility']);

function key(point) {
  if (point.type === 'Date') return 'Date:deadline';
  return `${point.type}:${point.label.replace(/^No\s+/i, '').replace(/:\s*.+$/, '').toLowerCase().trim()}`;
}

function segmentFor(source, quote) {
  return source.split(/(?<=[.!?])\s+|[\r\n]+|\s*[;•]\s*/u).find(part => part.includes(quote)) ?? quote;
}

function isRemoval(source, point) {
  if (/^No\s+/i.test(point.label)) return true;
  const segment = segmentFor(source, point.quote);
  const at = segment.toLowerCase().indexOf(point.quote.toLowerCase());
  if (at < 0) return false;
  const before = segment.slice(Math.max(0, at - 55), at);
  if (/\bdo\s+not\s+(?:remove|drop|cancel|exclude)\b/i.test(before)) return false;
  const negative = [...before.matchAll(/\b(?:remove|drop|cancel|exclude|without|no\s+longer(?:\s+need|\s+want)?|not\s+required|no)\b/gi)].at(-1);
  const positive = [...before.matchAll(/\b(?:add|include|keep|retain)\b/gi)].at(-1);
  return Boolean(negative && (!positive || negative.index > positive.index));
}

function comparableValue(point) {
  return point.quote.toLowerCase().replace(/[^a-z0-9₹$€£]+/g, ' ').trim();
}

export function compareScope(agreed, rawMessage) {
  const message = String(rawMessage ?? '').trim();
  if (message.length < 12) throw new Error('Paste a new client message with at least 12 characters.');
  if (message.length > 12000) throw new Error('Keep the new message under 12,000 characters.');
  const next = analyzeRequest(message);
  const original = new Map(agreed.confirmed.filter(x => !/^No\s+/i.test(x.label)).map(point => [key(point), point]));
  const exclusions = new Map(agreed.confirmed.filter(x => /^No\s+/i.test(x.label)).map(point => [key(point), point]));
  const added = [];
  const changed = [];
  const removed = [];
  const seen = new Set();

  // A missing mention is never a removal. Only an explicit retraction counts.
  for (const point of next.confirmed) {
    const id = key(point);
    if (seen.has(id)) continue;
    seen.add(id);
    const before = original.get(id);
    if (isRemoval(message, point)) {
      if (before) removed.push({ type: 'removed', label: before.label, before: before.quote, after: point.quote, source: message });
      else if (!exclusions.has(id)) added.push({ type: 'added', label: point.label, before: null, after: point.quote, source: message });
      continue;
    }
    if (exclusions.has(id)) changed.push({ type: 'changed', label: point.label, before: exclusions.get(id).quote, after: point.quote, source: message });
    else if (!before) added.push({ type: 'added', label: point.label, before: null, after: point.quote, source: message });
    else if (CHANGEABLE.has(point.type) && comparableValue(before) !== comparableValue(point)) {
      changed.push({ type: 'changed', label: point.label.replace(/:\s*.+$/, ''), before: before.quote, after: point.quote, source: message });
    }
  }

  // Custom agreed items may not be in the phrase dictionary. Their explicit removal still counts.
  for (const before of original.values()) {
    if (removed.some(item => item.label === before.label)) continue;
    const escaped = before.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = new RegExp(`\\b${escaped}\\b`, 'i').exec(message);
    if (match && isRemoval(message, { label: before.label, quote: match[0] })) {
      removed.push({ type: 'removed', label: before.label, before: before.quote, after: match[0], source: message });
    }
  }

  // Catch directly requested additions that are outside the phrase dictionary.
  for (const match of message.matchAll(/\b(?:add|include)\s+(?:a|an|the\s+)?([\w -]{3,48}?(?:page|section|feature|integration))\b/gi)) {
    const label = match[1].trim();
    if ([...original.values()].some(x => x.label.toLowerCase() === label.toLowerCase())) continue;
    if (added.some(x => x.after.toLowerCase().includes(label.toLowerCase()))) continue;
    added.push({ type: 'added', label, before: null, after: match[0], source: message });
  }

  const unresolved = next.unclear.map(point => ({ type: 'unclear', label: point.label, before: null, after: point.quote, source: message }));
  return { message, baselineSource: agreed.source, added, changed, removed, unresolved };
}
