import { analyzeRequest } from './analyzer.mjs';
import { mapClientReply, applyClientAnswers } from './answer-loop.mjs';
import { compareScope } from './scope-diff.mjs';
import { runLocalAIReview } from './browser-model.mjs';
import { buildWaitingPlan } from './waiting-plan.mjs';

const $ = id => document.getElementById(id);
const input = $('requestInput');
let current = null;
let reviewBeforeAnswers = null;
let mappedAnswers = null;
let lastDiff = null;
let toastTimer;
let saveTimer;
let restoring = false;
let waitingPlanText = '';
let activeStage = 'review';
const DRAFT_KEY = 'briefready:draft:v1';
const selectedInterpretations = new Map();

const samples = [
  {
    title: 'An open-ended ask',
    hint: 'Spot the decisions that are still missing',
    request: 'We need something eye-catching for our launch ASAP.',
  },
  {
    title: 'Bakery website',
    hint: 'Clear features mixed with vague wording',
    request: 'Hi! We need a modern website for our bakery, ideally 5 pages. Please add a contact form and an online ordering page. I can provide the logo and product photos. Maybe include a booking feature too. We need it quickly, and the budget is ₹45,000.',
  },
  {
    title: 'Product video edit',
    hint: 'Several outputs, footage, captions, and format',
    request: 'Please edit a 60-second product launch video and three 15-second social clips from our footage. Add captions and export vertical MP4 files. We will provide the raw footage and brand files. Please deliver by 12 March 2027. The budget is ₹25,000.',
  },
  {
    title: 'Coffee shop branding',
    hint: 'Logo, brand guide, formats, and style choices',
    request: 'We need a logo and a two-page brand guide for our new coffee shop. Deliver SVG and PNG files. We will provide the business name and reference images. We want a clean, premium look but have not chosen colours. Please send the first concepts by 20 February 2027.',
  },
  {
    title: 'Blog writing',
    hint: 'Article count, word length, sources, and revisions',
    request: 'Please write four 800-word blog articles about home gardening for first-time growers. We will send topic outlines and product links. Include two revision rounds and deliver the articles by 5 March 2027. The tone should feel friendly.',
  },
  {
    title: 'Investor pitch deck',
    hint: 'Slides, source material, revisions, and deadline',
    request: 'Design a 12-slide investor pitch deck with a market-size chart. We will provide the notes and figures. Deliver a PDF by 18 March 2027, with two revision rounds.',
  },
  {
    title: 'Social campaign',
    hint: 'Creative assets and an unclear approval point',
    request: 'Create eight social media graphics for our summer campaign. We will send the product photos and brand colours. Please make them bold and deliver PNG files by 10 April 2027. We have not decided who will approve the final designs.',
  },
  {
    title: 'Chess club portal',
    hint: 'Try the optional AI check on less direct wording',
    request: 'We need a private member portal for our chess club. Members should reserve tournament seats. We have the logo and member list ready. Please deliver it by 15 January 2027. We might add online payments later.',
  },
];

function showToast(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderReviewItem(item) {
  const card = element('article', `review-item ${item.status.toLowerCase()}`);
  card.dataset.category = item.type;
  const line = element('div', 'item-line');
  line.append(element('strong', '', item.label), element('span', 'item-type', item.type));
  card.append(line);
  if (item.status === 'Unclear' || (item.status === 'Confirmed' && !/is stated(?: in the request)?\.$/i.test(item.detail))) {
    card.append(element('p', '', item.detail));
  }
  if (item.quote) {
    card.append(element('div', 'evidence', `“${item.quote}”`));
    if (item.sourceId === 'reply') card.append(element('div', 'source-label', 'Source · client reply'));
  }
  if (item.modelSuggested) {
    card.classList.add('model-point');
    card.append(element('div', 'model-badge', 'Found by the on-device model · verify before sharing'));
  }
  if (item.status === 'Unclear' && item.choices?.length) {
    const panel = element('div', 'interpretations');
    panel.append(element('strong', 'interpretation-title', 'Possible interpretations · ask the client to choose'));
    const options = element('div', 'interpretation-options');
    item.choices.forEach(choice => {
      const button = element('button', 'interpretation-choice', choice);
      button.type = 'button';
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', () => {
        options.querySelectorAll('button').forEach(other => other.setAttribute('aria-pressed', String(other === button)));
        const subject = item.type === 'Wording' ? `“${item.quote}”` : item.label;
        const question = `Is ${choice.toLowerCase()} what you want for ${subject}? Please confirm or suggest another option.`;
        let target = selectedInterpretations.get(item.id);
        if (!target) target = [...$('questionItems').querySelectorAll('textarea')].find(editor => editor.value === item.question);
        if (!target) {
          $('questionItems').append(row('question', question));
          target = $('questionItems').lastElementChild.querySelector('textarea');
        } else target.value = question;
        selectedInterpretations.set(item.id, target);
        renumberQuestions();
        if ($('messageEditor').dataset.dirty !== 'true') updateClientMessage();
        showToast('Choice added as a question for the client');
      });
      options.append(button);
    });
    panel.append(options);
    card.append(panel);
  }
  return card;
}

function renderGroup(id, items, emptyMessage) {
  const container = $(id);
  container.replaceChildren();
  if (!items.length) container.append(element('p', 'empty-list', emptyMessage));
  else items.forEach(item => container.append(renderReviewItem(item)));
}

function row(kind, text, checked = false, id = '') {
  const wrap = element('div', 'editable-row');
  if (id) wrap.dataset.questionId = id;
  if (kind === 'checklist') {
    const check = element('input');
    check.type = 'checkbox';
    check.checked = checked;
    check.setAttribute('aria-label', `Mark ${text || 'item'} complete`);
    wrap.append(check);
  } else {
    wrap.append(element('span', 'question-number', String($('questionItems').children.length + 1).padStart(2, '0')));
  }
  const editor = element('textarea');
  editor.value = text;
  editor.rows = 2;
  editor.setAttribute('aria-label', kind === 'checklist' ? 'Edit checklist item' : 'Edit client question');
  const remove = element('button', '', '×');
  remove.type = 'button';
  remove.setAttribute('aria-label', `Remove ${kind} item`);
  remove.addEventListener('click', () => { wrap.remove(); if (kind === 'question') renumberQuestions(); });
  wrap.append(editor, remove);
  return wrap;
}

function renumberQuestions() {
  [...$('questionItems').children].forEach((item, index) => {
    item.querySelector('.question-number').textContent = String(index + 1).padStart(2, '0');
  });
}

function renderEditableLists(result) {
  const checks = $('checklistItems');
  checks.replaceChildren();
  if (!result.checklist.length) checks.append(element('p', 'empty-list', 'No deliverable was stated clearly. Ask the client before adding one.'));
  else result.checklist.forEach(item => checks.append(row('checklist', item.text, item.checked)));
  const questions = $('questionItems');
  questions.replaceChildren();
  result.questions.forEach(item => questions.append(row('question', item.text, false, item.id)));
  renumberQuestions();
}

function baselineRow(point = {}) {
  const wrap = element('div', 'baseline-row');
  const type = element('select');
  type.setAttribute('aria-label', 'Requirement category');
  for (const value of ['Deliverable', 'Feature', 'Scope', 'Date', 'Constraint', 'Responsibility', 'Audience', 'Acceptance', 'Decision']) {
    const option = element('option', '', value);
    option.value = value;
    type.append(option);
  }
  type.value = point.type || 'Feature';
  const label = element('input');
  label.type = 'text'; label.value = point.label ?? '';
  label.placeholder = 'Requirement name';
  label.setAttribute('aria-label', 'Agreed requirement name');
  const statement = element('input', 'statement');
  statement.type = 'text'; statement.value = point.quote ?? '';
  statement.placeholder = 'Agreed wording or value';
  statement.setAttribute('aria-label', 'Agreed wording or value');
  const remove = element('button', '', '×');
  remove.type = 'button';
  remove.setAttribute('aria-label', 'Remove agreed requirement');
  remove.addEventListener('click', () => wrap.remove());
  wrap.append(type, label, statement, remove);
  return wrap;
}

function renderBaseline(result) {
  $('baselineItems').replaceChildren(...result.confirmed.map(baselineRow));
}

function agreedBaseline() {
  const confirmed = [...$('baselineItems').querySelectorAll('.baseline-row')].map((item, index) => ({
    id: `agreed-${index}`, type: item.querySelector('select').value,
    label: item.querySelector('input[aria-label="Agreed requirement name"]').value.trim(),
    quote: item.querySelector('input[aria-label="Agreed wording or value"]').value.trim(),
    status: 'Confirmed',
  })).filter(item => item.label && item.quote);
  if (!confirmed.length) throw new Error('Add at least one agreed requirement to compare.');
  return { source: current.source, confirmed };
}

function filterCategory(category) {
  document.querySelectorAll('.review-group').forEach(group => {
    let visible = 0;
    group.querySelectorAll('.review-item').forEach(item => {
      item.hidden = category !== 'All' && item.dataset.category !== category;
      if (!item.hidden) visible++;
    });
    group.hidden = category !== 'All' && visible === 0;
  });
  document.querySelectorAll('.category-filter').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.category === category)));
}

function renderCategories(result) {
  const container = $('categoryFilters');
  container.replaceChildren();
  const items = [...result.confirmed, ...result.unclear, ...result.missing];
  const counts = new Map();
  for (const item of items) counts.set(item.type, (counts.get(item.type) || 0) + 1);
  for (const [category, count] of [['All', items.length], ...counts]) {
    const button = element('button', 'category-filter');
    button.type = 'button';
    button.dataset.category = category;
    button.setAttribute('aria-pressed', String(category === 'All'));
    button.append(document.createTextNode(category), element('b', '', String(count)));
    button.addEventListener('click', () => filterCategory(category));
    container.append(button);
  }
  filterCategory('All');
}

const stages = { review: 'stageReview', draft: 'stageDraft', answers: 'answers-stage', changes: 'changes-stage' };
const stageHeadings = {
  review: ['What do we know?', 'Every confirmed point links to the client’s words.'],
  draft: ['Make the brief yours.', 'Edit the brief, checklist, and questions before sharing.'],
  answers: ['Resolve the answers.', 'Only approved client replies update the brief.'],
  changes: ['What changed?', 'Compare a new message with the agreed requirements.'],
};

function showStage(stage, { scroll = true } = {}) {
  if (!stages[stage]) return;
  activeStage = stage;
  for (const [name, id] of Object.entries(stages)) $(id).hidden = name !== stage;
  for (const button of document.querySelectorAll('.journey-nav [data-stage]')) {
    if (button.dataset.stage === stage) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  }
  const [heading, description] = stageHeadings[stage];
  $('resultStageTitle').textContent = heading;
  $('resultStageDescription').textContent = description;
  if (stage === 'answers') {
    const questions = editedQuestions();
    $('stageQuestions').replaceChildren(...questions.map(question => element('li', '', question.text)));
  }
  if (scroll) $('results').scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}

function render(result, { scroll = true } = {}) {
  current = result;
  selectedInterpretations.clear();
  $('emptyState').hidden = true;
  $('results').hidden = false;
  $('sourcePanel').hidden = false;
  $('sourceQuote').textContent = result.source;
  $('confirmedCount').textContent = result.confirmed.length;
  $('unclearCount').textContent = result.unclear.length;
  $('missingCount').textContent = result.missing.length;
  const waiting = buildWaitingPlan(result);
  $('safeWorkList').replaceChildren(...waiting.safe.map(action => element('li', '', action)));
  $('waitingHold').textContent = waiting.hold;
  waitingPlanText = `Safe to prepare while waiting:\n${waiting.safe.map(action => `• ${action}`).join('\n')}\n\nWait for the client:\n${waiting.hold}`;
  renderGroup('confirmedItems', result.confirmed, 'No explicit details identified. Ask the client to name the deliverable.');
  renderGroup('unclearItems', result.unclear, 'No vague or tentative wording found.');
  renderGroup('missingItems', result.missing, 'No common gaps identified. Check the request with the client.');
  renderCategories(result);
  $('briefEditor').value = result.brief;
  renderEditableLists(result);
  renderBaseline(result);
  updateClientMessage();
  $('scopeChanges').hidden = true;
  lastDiff = null;
  showStage(activeStage, { scroll });
  scheduleSave();
}

function saveDraft() {
  if (restoring) return;
  try {
    const snapshot = {
      version: 1, input: input.value, review: current, base: reviewBeforeAnswers,
      brief: $('briefEditor').value, message: $('messageEditor').value,
      checklist: [...$('checklistItems').querySelectorAll('.editable-row')].map(item => ({ text: item.querySelector('textarea').value, checked: item.querySelector('input').checked })),
      questions: [...$('questionItems').querySelectorAll('.editable-row')].map(item => ({ id: item.dataset.questionId ?? '', text: item.querySelector('textarea').value })),
      baseline: [...$('baselineItems').querySelectorAll('.baseline-row')].map(item => ({ type: item.querySelector('select').value, label: item.querySelector('input[aria-label="Agreed requirement name"]').value, quote: item.querySelector('input[aria-label="Agreed wording or value"]').value })),
      reply: $('replyInput').value, change: $('changeInput').value,
    };
    localStorage.setItem(DRAFT_KEY, JSON.stringify(snapshot));
    $('saveState').textContent = 'Saved in this browser';
  } catch { $('saveState').textContent = 'Browser storage unavailable · copy your result'; }
}

function scheduleSave() {
  if (restoring) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveDraft, 160);
}

function restoreDraft() {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null');
    if (!saved || saved.version !== 1) return;
    restoring = true;
    input.value = typeof saved.input === 'string' ? saved.input : '';
    $('charCount').textContent = `${input.value.length.toLocaleString()} / 12,000`;
    if (saved.review && typeof saved.review.source === 'string' && Array.isArray(saved.review.confirmed) && Array.isArray(saved.review.missing)) {
      reviewBeforeAnswers = saved.base && Array.isArray(saved.base.confirmed) ? saved.base : saved.review;
      render(saved.review, { scroll: false });
      if (typeof saved.brief === 'string') $('briefEditor').value = saved.brief;
      if (typeof saved.message === 'string') $('messageEditor').value = saved.message;
      if (Array.isArray(saved.checklist)) $('checklistItems').replaceChildren(...saved.checklist.map(item => row('checklist', String(item.text ?? ''), Boolean(item.checked))));
      if (Array.isArray(saved.questions)) {
        $('questionItems').replaceChildren(...saved.questions.map(item => row('question', String(item.text ?? ''), false, String(item.id ?? ''))));
        renumberQuestions();
      }
      if (Array.isArray(saved.baseline)) $('baselineItems').replaceChildren(...saved.baseline.map(baselineRow));
      $('aiReviewBtn').disabled = Boolean(saved.review.replySource || saved.review.modelChecked);
      if (saved.review.modelChecked) {
        $('aiReviewBtn').textContent = 'AI check complete ✓';
        setStatus('aiStatus', `AI check complete · ${saved.review.modelSuggestions ?? 0} additional evidence-backed point${saved.review.modelSuggestions === 1 ? '' : 's'} found.`, 'success');
      }
    }
    $('replyInput').value = typeof saved.reply === 'string' ? saved.reply : '';
    $('changeInput').value = typeof saved.change === 'string' ? saved.change : '';
    $('saveState').textContent = 'Saved in this browser';
  } catch { /* An old or blocked local draft must never stop the product. */ }
  finally { restoring = false; }
}

function listValues(id) {
  return [...$(id).querySelectorAll('textarea')].map(editor => editor.value.trim()).filter(Boolean);
}

function checklistText() {
  return [...$('checklistItems').children].map(row => {
    const text = row.querySelector('textarea')?.value.trim();
    return text ? `- [${row.querySelector('input[type=checkbox]')?.checked ? 'x' : ' '}] ${text}` : null;
  }).filter(Boolean).join('\n');
}

function questionsText() {
  return listValues('questionItems').map((text, index) => `${index + 1}. ${text}`).join('\n');
}

function updateClientMessage() {
  const questions = questionsText();
  $('messageEditor').value = questions
    ? `Hi,\n\nThanks for sending the project request. Before I begin, could you please clarify a few details?\n\n${questions}\n\nOnce I have your answers, I can confirm the scope and next steps.\n\nThanks!`
    : 'Hi,\n\nThanks for the project request. Could you confirm the remaining details before I begin?\n\nThanks!';
  $('messageEditor').dataset.dirty = 'false';
}

function allText() {
  if (!current) return '';
  const evidence = (items, label) => `${label}\n${items.map(x => `- ${x.label}${x.quote ? ` (source: “${x.quote}”)` : ''}`).join('\n') || '- None identified'}`;
  return [
    'BRIEFREADY · PROJECT REQUEST REVIEW',
    '', 'ORIGINAL REQUEST', current.source,
    '', evidence(current.confirmed, 'CONFIRMED'),
    '', evidence(current.unclear, 'UNCLEAR'),
    '', evidence(current.missing, 'MISSING'),
    '', $('briefEditor').value.trim(),
    '', 'DELIVERABLES CHECKLIST', checklistText(),
    '', 'QUESTIONS FOR THE CLIENT', questionsText(),
    '', 'MESSAGE FOR THE CLIENT', $('messageEditor').value.trim(),
    ...(current.replySource ? ['', 'CLIENT REPLY', current.replySource] : []),
    '', 'AGREED REQUIREMENTS FOR COMPARISON', ...[...$('baselineItems').querySelectorAll('.baseline-row')].map(item => `${item.querySelector('select').value}: ${item.querySelector('input[aria-label="Agreed requirement name"]').value.trim()} — ${item.querySelector('input[aria-label="Agreed wording or value"]').value.trim()}`),
    ...(lastDiff ? ['', 'SCOPE CHANGE REVIEW', ...[...lastDiff.added, ...lastDiff.changed, ...lastDiff.removed, ...lastDiff.unresolved].map(x => `- ${x.type.toUpperCase()}: ${x.label} | Previous: ${x.before ?? '—'} | New: ${x.after}`)] : []),
  ].join('\n');
}

async function copyText(value, label) {
  if (!value.trim()) return showToast('There is nothing to copy yet.');
  try {
    await navigator.clipboard.writeText(value);
    showToast(`${label} copied`);
  } catch {
    const helper = element('textarea');
    helper.value = value;
    helper.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
    document.body.append(helper);
    helper.select();
    const success = document.execCommand('copy');
    helper.remove();
    showToast(success ? `${label} copied` : 'Copy failed. Select the text and copy it manually.');
  }
}

function runReview() {
  $('inputError').hidden = true;
  try {
    reviewBeforeAnswers = analyzeRequest(input.value);
    mappedAnswers = null;
    $('replyInput').value = '';
    $('changeInput').value = '';
    $('answerMappings').replaceChildren();
    $('answerMappings').hidden = true;
    $('applyAnswersBtn').hidden = true;
    $('aiReviewBtn').disabled = false;
    $('aiReviewBtn').textContent = 'Run AI check ↗';
    $('reviewBtn').firstElementChild.textContent = 'Review request';
    $('aiStatus').textContent = 'First use downloads ~23 MB. Runs on your device.';
    activeStage = 'review';
    render(reviewBeforeAnswers);
  }
  catch (error) {
    $('inputError').textContent = error.message;
    $('inputError').hidden = false;
    input.focus();
  }
}

input.addEventListener('input', () => {
  $('charCount').textContent = `${input.value.length.toLocaleString()} / 12,000`;
  $('inputError').hidden = true;
  if (current && input.value.trim() !== current.source) $('reviewBtn').firstElementChild.textContent = 'Review updated request';
});
const sampleMenu = $('sampleMenu');
for (const sample of samples) {
  const button = element('button', 'sample-option');
  button.type = 'button';
  button.append(element('strong', '', sample.title), element('span', '', sample.hint));
  button.setAttribute('aria-label', `Load sample: ${sample.title}`);
  button.addEventListener('click', () => {
    input.value = sample.request;
    input.dispatchEvent(new Event('input'));
    sampleMenu.hidden = true;
    $('sampleBtn').setAttribute('aria-expanded', 'false');
    input.focus();
    showToast(`${sample.title} sample loaded`);
  });
  $('sampleList').append(button);
}
$('sampleBtn').addEventListener('click', () => {
  sampleMenu.hidden = !sampleMenu.hidden;
  $('sampleBtn').setAttribute('aria-expanded', String(!sampleMenu.hidden));
});
$('heroSampleBtn').addEventListener('click', () => {
  input.value = samples[1].request;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  runReview();
});
sampleMenu.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  sampleMenu.hidden = true;
  $('sampleBtn').setAttribute('aria-expanded', 'false');
  $('sampleBtn').focus();
});
$('reviewBtn').addEventListener('click', runReview);
$('results').addEventListener('click', event => {
  const button = event.target instanceof Element ? event.target.closest('button[data-stage]') : null;
  if (button) showStage(button.dataset.stage);
});
$('copyBriefBtn').addEventListener('click', () => copyText($('briefEditor').value, 'Brief'));
$('copyChecklistBtn').addEventListener('click', () => copyText(checklistText(), 'Checklist'));
$('copyQuestionsBtn').addEventListener('click', () => copyText(questionsText(), 'Questions'));
$('copyAllBtn').addEventListener('click', () => copyText(allText(), 'Full review'));
$('copyMessageBtn').addEventListener('click', () => copyText($('messageEditor').value, 'Client message'));
$('copyWaitingBtn').addEventListener('click', () => copyText(waitingPlanText, 'Next steps'));
$('messageEditor').addEventListener('input', () => { $('messageEditor').dataset.dirty = 'true'; });
$('refreshMessageBtn').addEventListener('click', () => { updateClientMessage(); showToast('Message updated from your questions'); });
$('downloadBtn').addEventListener('click', () => {
  if (!current) return;
  const url = URL.createObjectURL(new Blob([allText()], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'briefready-review.txt';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Review downloaded');
});
$('addChecklistBtn').addEventListener('click', () => { $('checklistItems').append(row('checklist', '')); $('checklistItems').lastElementChild.querySelector('textarea').focus(); });
$('addQuestionBtn').addEventListener('click', () => { $('questionItems').append(row('question', '')); $('questionItems').lastElementChild.querySelector('textarea').focus(); });

function setStatus(id, message, kind = '') {
  const status = $(id);
  status.textContent = message;
  status.className = `action-status ${kind}`.trim();
}

$('aiReviewBtn').addEventListener('click', async () => {
  if (!reviewBeforeAnswers || $('aiReviewBtn').disabled) return;
  const button = $('aiReviewBtn');
  button.disabled = true;
  let succeeded = false;
  setStatus('aiStatus', 'Preparing the local model…');
  try {
    const reviewed = await Promise.race([
      runLocalAIReview(reviewBeforeAnswers, message => setStatus('aiStatus', message)),
      new Promise((_, reject) => setTimeout(() => reject(new Error('The model took too long to load. Your rules-based review is still available.')), 90000)),
    ]);
    reviewed.modelChecked = true;
    reviewBeforeAnswers = reviewed;
    mappedAnswers = null;
    $('answerMappings').hidden = true;
    $('applyAnswersBtn').hidden = true;
    render(reviewed);
    setStatus('aiStatus', `AI check complete · ${reviewed.modelSuggestions} additional evidence-backed point${reviewed.modelSuggestions === 1 ? '' : 's'} found.`, 'success');
    button.textContent = 'AI check complete ✓';
    succeeded = true;
    showToast('AI check complete');
  } catch (error) {
    setStatus('aiStatus', `AI check unavailable: ${error.message} The original review still works.`, 'error');
  } finally { button.disabled = succeeded || Boolean(current?.replySource); }
});

function editedQuestions() {
  return [...$('questionItems').children].map((item, index) => ({
    id: item.dataset.questionId || `question-added-${index}`,
    text: item.querySelector('textarea')?.value.trim() ?? '',
  })).filter(x => x.text);
}

function renderMappings(mapped) {
  const container = $('answerMappings');
  container.replaceChildren();
  mapped.mappings.forEach((entry, index) => {
    const card = element('article', 'answer-mapping');
    const head = element('div', 'answer-mapping-head');
    head.append(element('span', 'answer-mapping-index', String(index + 1).padStart(2, '0')));
    const title = element('div');
    title.append(element('strong', '', entry.question), element('small', '', 'Check that this reply answers the question.'));
    head.append(title);
    const editor = element('textarea');
    editor.value = entry.answer;
    editor.placeholder = 'No answer matched. Leave this open, or paste an exact phrase from the reply above.';
    editor.setAttribute('aria-label', `Client answer to question ${index + 1}`);
    const footer = element('footer');
    const label = element('label');
    const check = element('input');
    check.type = 'checkbox';
    check.checked = entry.accepted;
    label.append(check, document.createTextNode(' Confirm this answer'));
    const note = element('span', '', entry.accepted ? 'Will enter the revised brief' : 'Stays open until confirmed');
    check.addEventListener('change', () => { note.textContent = check.checked ? 'Will enter the revised brief' : 'Stays open until confirmed'; });
    footer.append(label, note);
    card.append(head, editor, footer);
    container.append(card);
  });
  if (mapped.unmatched.length) container.append(element('div', 'unmatched-note', `${mapped.unmatched.length} line${mapped.unmatched.length === 1 ? '' : 's'} could not be matched. Review the original reply and paste any relevant exact wording into an answer field.`));
  container.hidden = false;
  $('applyAnswersBtn').hidden = false;
}

$('mapAnswersBtn').addEventListener('click', () => {
  try {
    const questions = editedQuestions();
    if (!questions.length) throw new Error('Add at least one client question above first.');
    mappedAnswers = mapClientReply($('replyInput').value, questions);
    renderMappings(mappedAnswers);
    setStatus('replyStatus', `Matched ${mappedAnswers.mappings.filter(x => x.answer).length} of ${questions.length} questions. Review the answers below.`, 'success');
  } catch (error) { setStatus('replyStatus', error.message, 'error'); }
});

$('applyAnswersBtn').addEventListener('click', () => {
  if (!mappedAnswers || !reviewBeforeAnswers) return;
  try {
    const cards = [...$('answerMappings').querySelectorAll('.answer-mapping')];
    const mappings = mappedAnswers.mappings.map((entry, index) => ({
      ...entry,
      answer: cards[index].querySelector('textarea').value.trim(),
      accepted: cards[index].querySelector('input[type=checkbox]').checked,
    }));
    const updated = applyClientAnswers(reviewBeforeAnswers, { ...mappedAnswers, mappings });
    reviewBeforeAnswers = updated;
    render(updated);
    $('aiReviewBtn').disabled = true;
    $('answerMappings').hidden = false;
    $('applyAnswersBtn').hidden = false;
    setStatus('replyStatus', `${updated.acceptedCount} answer${updated.acceptedCount === 1 ? '' : 's'} added to the revised brief. Unanswered points remain open.`, 'success');
    showToast('Brief updated from client answers');
  } catch (error) { setStatus('replyStatus', error.message, 'error'); }
});

function renderChangeList(diff) {
  const container = $('scopeChanges');
  container.replaceChildren();
  const summary = element('div', 'change-summary');
  for (const [label, count] of [['Added', diff.added.length], ['Changed', diff.changed.length], ['Removed', diff.removed.length], ['Needs clarification', diff.unresolved.length]]) summary.append(element('span', '', `${count} ${label.toLowerCase()}`));
  container.append(summary);
  const items = [...diff.added, ...diff.changed, ...diff.removed, ...diff.unresolved];
  if (!items.length) container.append(element('div', 'change-empty', 'No explicit scope change was found. The client may still have left details unstated; check before agreeing to work.'));
  for (const item of items) {
    const card = element('article', `change-card ${item.type}`);
    const header = element('header');
    header.append(element('strong', '', item.label), element('span', '', item.type === 'unclear' ? 'Needs clarification' : item.type));
    card.append(header);
    if (item.before) {
      const before = element('p'); before.append(element('b', '', 'Agreed: '), document.createTextNode(`“${item.before}”`)); card.append(before);
    }
    const after = element('p'); after.append(element('b', '', 'New message: '), document.createTextNode(`“${item.after}”`)); card.append(after);
    container.append(card);
  }
  container.hidden = false;
}

$('compareBtn').addEventListener('click', () => {
  if (!current) return;
  try {
    lastDiff = compareScope(agreedBaseline(), $('changeInput').value);
    renderChangeList(lastDiff);
    const count = lastDiff.added.length + lastDiff.changed.length + lastDiff.removed.length;
    setStatus('compareStatus', `${count} explicit change${count === 1 ? '' : 's'} found. Review each one with the client.`, 'success');
  } catch (error) { setStatus('compareStatus', error.message, 'error'); }
});

$('addBaselineBtn').addEventListener('click', () => {
  const item = baselineRow();
  $('baselineItems').append(item);
  item.querySelector('input[aria-label="Agreed requirement name"]').focus();
});
$('refreshBaselineBtn').addEventListener('click', () => {
  if (!current) return;
  renderBaseline(current);
  $('scopeChanges').hidden = true;
  lastDiff = null;
  setStatus('compareStatus', 'Agreed requirements reset from the current review. Check them before comparing.');
});

const workspace = $('workspace');
workspace.addEventListener('input', scheduleSave);
workspace.addEventListener('change', scheduleSave);
workspace.addEventListener('click', scheduleSave);
$('clearDraftBtn').addEventListener('click', event => {
  event.stopPropagation();
  if (!window.confirm('Clear this draft from this browser?')) return;
  clearTimeout(saveTimer);
  try { localStorage.removeItem(DRAFT_KEY); } catch { /* Browser storage may be disabled. */ }
  current = null; reviewBeforeAnswers = null; mappedAnswers = null; lastDiff = null;
  input.value = '';
  $('charCount').textContent = '0 / 12,000';
  $('reviewBtn').firstElementChild.textContent = 'Review request';
  $('inputError').hidden = true;
  $('results').hidden = true;
  $('sourcePanel').hidden = true;
  $('emptyState').hidden = false;
  $('replyInput').value = '';
  $('changeInput').value = '';
  $('answerMappings').replaceChildren();
  $('answerMappings').hidden = true;
  $('scopeChanges').replaceChildren();
  $('scopeChanges').hidden = true;
  $('saveState').textContent = 'Draft cleared';
  showToast('Draft cleared');
});

restoreDraft();
