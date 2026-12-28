import { buildReview } from './review-builder.mjs';

const TENTATIVE = /\b(?:maybe|perhaps|possibly|might|could|not sure|probably|if possible|to be decided|tbd)\b/i;

export function mapClientReply(reply, questions) {
  const source = String(reply ?? '').trim();
  if (source.length < 3) throw new Error('Paste the client’s reply before mapping answers.');
  if (source.length > 12000) throw new Error('Keep the client’s reply under 12,000 characters.');
  const lines = source.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const answers = Array(questions.length).fill('');
  const unmatched = [];
  let next = 0;
  for (const line of lines) {
    const numbered = /^(?:answer\s*)?(\d{1,2})\s*[).:\-]\s*(.+)$/i.exec(line);
    const answer = numbered ? numbered[2].trim() : line.replace(/^[•-]\s*/, '').trim();
    const index = numbered ? Number(numbered[1]) - 1 : answers.findIndex((value, i) => !value && i >= next);
    if (!answer) continue;
    if (index >= 0 && index < answers.length && !answers[index]) {
      answers[index] = answer;
      next = index + 1;
    } else unmatched.push(line);
  }
  return {
    source,
    mappings: questions.map((question, index) => ({
      questionId: question.id, question: question.text, answer: answers[index],
      accepted: Boolean(answers[index]) && !TENTATIVE.test(answers[index]),
    })),
    unmatched,
  };
}

export function applyClientAnswers(review, mapped) {
  const incomingReply = String(mapped?.source ?? '').trim();
  if (!incomingReply) throw new Error('The original client reply is missing.');
  const replySource = review.replySource && !review.replySource.includes(incomingReply) ? `${review.replySource}\n\n${incomingReply}` : review.replySource || incomingReply;
  const confirmed = [...review.confirmed];
  const unclear = [...review.unclear];
  const missing = [...review.missing];
  let acceptedCount = 0;
  for (const entry of mapped.mappings ?? []) {
    const answer = String(entry.answer ?? '').trim();
    if (!entry.accepted || !answer) continue;
    if (!incomingReply.includes(answer)) throw new Error('An accepted answer must be an exact phrase from the pasted client reply.');
    const question = review.questions.find(x => x.id === entry.questionId) ?? { id: entry.questionId, text: entry.question };
    const previousId = `reply-${question.id}`;
    const previous = confirmed.find(x => x.id === previousId);
    if (previous) confirmed.splice(confirmed.indexOf(previous), 1);
    let original;
    if (question.id.startsWith('question-unclear-')) {
      const suffix = question.id.slice('question-unclear-'.length);
      original = review.unclear.find(x => x.id === suffix) ?? review.unclear[Number(suffix)];
      if (original) {
        const at = unclear.findIndex(x => x.id === original.id);
        if (at !== -1) unclear.splice(at, 1);
      }
    } else if (question.id.startsWith('question-missing-')) {
      const originalId = question.id.slice('question-'.length);
      original = review.missing.find(x => x.id === originalId);
      if (original) {
        const at = missing.findIndex(x => x.id === original.id);
        if (at !== -1) missing.splice(at, 1);
      }
    }
    const answersDate = /\b(?:date|deadline|when|quickly|asap)\b/i.test(question.text) && /\b(?:\d{1,2}[\/.-]\d{1,2}|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2})\b/i.test(answer);
    if (answersDate) {
      const at = missing.findIndex(item => item.label === 'Delivery date');
      if (at !== -1) missing.splice(at, 1);
    }
    confirmed.push({
      id: previousId, type: answersDate ? 'Date' : original?.type ?? previous?.type ?? 'Decision',
      label: answersDate ? 'Deadline' : original?.type === 'Wording' ? 'Design direction' : original?.label ?? previous?.label ?? question.text,
      detail: 'Confirmed in the client’s follow-up reply.',
      quote: answer, status: 'Confirmed', sourceId: 'reply',
    });
    acceptedCount++;
  }
  return { ...buildReview({ source: review.source, replySource, confirmed, unclear, missing }), method: review.method, modelChecked: review.modelChecked ?? false, modelSuggestions: review.modelSuggestions ?? 0, acceptedCount };
}
