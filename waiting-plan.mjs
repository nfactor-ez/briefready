export function buildWaitingPlan(review) {
  const confirmed = review?.confirmed ?? [];
  const open = [...(review?.unclear ?? []), ...(review?.missing ?? [])];
  const safe = [];
  const ofType = type => confirmed.filter(item => item.type === type);
  const names = items => [...new Set(items.map(item => item.label))].slice(0, 3).join(', ');

  if (ofType('Deliverable').length) {
    safe.push(`Outline only the named deliverables: ${names(ofType('Deliverable'))}.`);
  }
  if (ofType('Feature').length) {
    safe.push(`List the requested features: ${names(ofType('Feature'))}.`);
  }
  if (ofType('Responsibility').length) {
    safe.push('List the materials or responsibilities the client explicitly offered.');
  }
  if (open.length) safe.push('Send the open questions and keep their answers out of the brief until confirmed.');
  if (!safe.length) safe.push('Review the original message with the client before starting work.');

  const hold = open.length
    ? `Do not build or promise unresolved work, including ${names(open)}.`
    : 'No common gaps were found. Ask the client to approve the brief before starting delivery.';

  return { safe: safe.slice(0, 4), hold };
}
