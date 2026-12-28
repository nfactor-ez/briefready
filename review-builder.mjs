// Builds shareable outputs only from evidence-backed, confirmed points.
export function buildReview({ source, confirmed, unclear, missing, replySource = '' }) {
  const dateQuestionAlreadyAsked = unclear.some(x => /\b(?:quickly|soon|asap|urgent|fast)\b/i.test(x.quote ?? ''));
  const questions = [
    ...unclear.filter(x => x.question).map(x => ({ id: `question-unclear-${x.id}`, text: x.question, priority: 0 })),
    ...missing.filter(x => !(x.label === 'Delivery date' && dateQuestionAlreadyAsked)).map(x => ({ id: `question-${x.id}`, text: x.question, priority: x.priority })),
  ]
    .filter((q, i, all) => all.findIndex(other => other.text === q.text) === i)
    .sort((a, b) => a.priority - b.priority)
    .slice(0, 6);

  const deliverables = confirmed.filter(x => x.type === 'Deliverable' && !x.label.startsWith('No '));
  const citation = x => x.sourceId === 'reply' ? `${x.quote} [client reply]` : x.quote;
  const facts = confirmed.filter(x => x.type !== 'Deliverable').map(x => `• ${x.label}${x.label.includes(':') ? '' : ` — ${citation(x)}`}`);
  const brief = [
    'PROJECT BRIEF · DRAFT',
    '',
    `Deliverable: ${deliverables.length ? deliverables.map(x => x.label).join(', ') : 'To be confirmed'}`,
    `Audience: ${confirmed.find(x => x.label === 'Target audience')?.quote ?? 'To be confirmed'}`,
    `Deadline: ${confirmed.find(x => x.type === 'Date')?.quote ?? 'To be confirmed'}`,
    `Budget: ${confirmed.find(x => x.label === 'Budget')?.quote ?? 'To be confirmed'}`,
    '',
    'Confirmed details',
    facts.length ? facts.join('\n') : 'To be confirmed',
    '',
    'Open decisions',
    missing.length || unclear.length ? [...unclear.map(x => `• ${x.label}: To be confirmed`), ...missing.map(x => `• ${x.label}: To be confirmed`)].join('\n') : 'None identified. Confirm with the client before starting.',
  ].join('\n');

  return {
    source, replySource, confirmed, unclear, missing, questions, brief,
    checklist: deliverables.map((x, i) => ({ id: `check-${i}`, text: `Deliver ${x.label}`, checked: false, quote: x.quote, sourceId: x.sourceId ?? 'original' })),
    method: 'Local phrase and pattern review',
  };
}
