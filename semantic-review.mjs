import { buildReview } from './review-builder.mjs';

const PROTOTYPES = [
  ['Deliverable', 'We need a new customer portal for our organization.'],
  ['Deliverable', 'Build a website or application as the final output.'],
  ['Deliverable', 'Please create a document, report, or presentation.'],
  ['Feature', 'Members should be able to reserve seats.'],
  ['Feature', 'Customers need to book appointments online.'],
  ['Feature', 'Users can upload documents and manage their accounts.'],
  ['Responsibility', 'The client will provide materials and content.'],
  ['Responsibility', 'The builder is responsible for preparing these assets.'],
  ['Scope', 'The project includes these pages, screens, or sections.'],
  ['Date', 'The work must be delivered by this deadline.'],
  ['Constraint', 'The project must stay within a budget or technical restriction.'],
  ['Audience', 'The product is intended for this group of people.'],
  ['Acceptance', 'The client will approve the project when these conditions are met.'],
];

const HEDGE = /\b(?:maybe|perhaps|possibly|might|could|if possible|optional|considering|probably|not sure)\b/i;
const NEGATION = /\b(?:no|without|do not|don't|does not|doesn't|not required|exclude)\b/i;

function splitSource(source) {
  return source.split(/(?<=[.!?])\s+|[\r\n]+|\s*[;•]\s*/u)
    .map(x => x.trim()).filter(x => x.length >= 12 && x.length <= 320).slice(0, 18);
}

function dot(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) return 0;
  let product = 0, left = 0, right = 0;
  for (let i = 0; i < a.length; i++) { product += a[i] * b[i]; left += a[i] ** 2; right += b[i] ** 2; }
  return left && right ? product / Math.sqrt(left * right) : 0;
}

function directCandidate(segment, base) {
  const actorAction = /\b(?:users|members|customers|visitors|clients)\s+(?:should|must|can|will)\s+(?:be able to\s+)?([^.!?;]{3,80})/i.exec(segment);
  if (actorAction) return { type: 'Feature', label: actorAction[1].trim().replace(/[.!?]+$/, '').slice(0, 85) };
  if (/\b(?:we|i|client)\s+(?:can|will|shall)\s+(?:provide|send|supply)\b/i.test(segment)) return null;
  const requestedOutput = /\b(?:we need|we want|we require|please\s+(?:build|create|develop|design|make|deliver)|build|create|develop|design|make|deliver)\s+(?:(?:an?|the|our)\s+)?((?:[\w-]+\s+){0,4}(?:portal|dashboard|app|application|website|site|tool|system|platform|document|report|presentation|brochure|model))\b/i.exec(segment);
  if (!requestedOutput) return null;
  if (base.confirmed.some(x => x.type === 'Deliverable') && /\b(?:we need|we want|we require)\s+(?:the|our|this)\s+(?:site|website|app|application|portal|dashboard|platform|tool|system)\b/i.test(segment)) return null;
  return { type: 'Deliverable', label: requestedOutput[1].trim().slice(0, 85) };
}

export async function reviewWithEmbeddings(base, embed) {
  const segments = splitSource(base.source);
  if (!segments.length) return { ...base, modelSuggestions: 0 };
  const vectors = await embed([...segments, ...PROTOTYPES.map(x => x[1])]);
  if (!Array.isArray(vectors) || vectors.length !== segments.length + PROTOTYPES.length) throw new Error('The local model returned an unexpected result.');
  const confirmed = [...base.confirmed];
  const unclear = [...base.unclear];
  const missing = [...base.missing];
  let modelSuggestions = 0;

  segments.forEach((segment, index) => {
    if (!base.source.includes(segment)) return;
    const candidate = directCandidate(segment, base);
    if (!candidate) return;
    const score = Math.max(...PROTOTYPES.map(([type], i) => type === candidate.type ? dot(vectors[index], vectors[segments.length + i]) : -1));
    if (score < 0.24) return;
    if ([...confirmed, ...unclear].some(point => point.type === candidate.type && point.quote && segment.includes(point.quote))) return;
    const certain = !HEDGE.test(segment) && !NEGATION.test(segment);
    const point = {
      id: `model-${index}`, type: candidate.type, label: candidate.label,
      detail: certain ? 'Identified by the local semantic model; check the exact source quote.' : 'The local semantic model found a possible detail. Confirm its meaning with the client.',
      quote: segment, status: certain ? 'Confirmed' : 'Unclear', sourceId: 'original', modelSuggested: true,
      ...(!certain ? { question: `Does “${segment}” belong in the agreed scope, and what exactly should it mean?` } : {}),
    };
    (certain ? confirmed : unclear).push(point);
    if (certain) {
      const gap = { Deliverable: 'Specific deliverable', Feature: 'Core actions and features' }[candidate.type];
      if (gap) {
        const at = missing.findIndex(item => item.label === gap);
        if (at !== -1) missing.splice(at, 1);
      }
    }
    modelSuggestions++;
  });

  const review = buildReview({ source: base.source, replySource: base.replySource ?? '', confirmed, unclear, missing });
  return { ...review, modelSuggestions, method: 'Rules + on-device MiniLM semantic model' };
}
