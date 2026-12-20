import { analyzeRequest } from './analyzer.mjs?v=20261220-2';

const $ = id => document.getElementById(id);
const input = $('requestInput');
let current = null;
let toastTimer;
const selectedInterpretations = new Map();

const example = `Hi! We need a modern website for our bakery, ideally 5 pages. Please add a contact form and an online ordering page. I can provide the logo and product photos. Maybe include a booking feature too. We need it quickly, and the budget is ₹45,000.`;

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
  card.append(line, element('p', '', item.detail));
  if (item.quote) card.append(element('div', 'evidence', `“${item.quote}”`));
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

function row(kind, text, checked = false) {
  const wrap = element('div', 'editable-row');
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
  result.questions.forEach(item => questions.append(row('question', item.text)));
  renumberQuestions();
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

function render(result) {
  current = result;
  selectedInterpretations.clear();
  $('emptyState').hidden = true;
  $('results').hidden = false;
  $('sourcePanel').hidden = false;
  $('sourceQuote').textContent = result.source;
  $('confirmedCount').textContent = result.confirmed.length;
  $('unclearCount').textContent = result.unclear.length;
  $('missingCount').textContent = result.missing.length;
  renderGroup('confirmedItems', result.confirmed, 'No explicit details identified. Ask the client to name the deliverable.');
  renderGroup('unclearItems', result.unclear, 'No vague or tentative wording found.');
  renderGroup('missingItems', result.missing, 'No common gaps identified. Check the request with the client.');
  renderCategories(result);
  $('briefEditor').value = result.brief;
  renderEditableLists(result);
  updateClientMessage();
  $('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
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
  try { render(analyzeRequest(input.value)); }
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
$('sampleBtn').addEventListener('click', () => { input.value = example; input.dispatchEvent(new Event('input')); input.focus(); });
$('reviewBtn').addEventListener('click', runReview);
$('copyBriefBtn').addEventListener('click', () => copyText($('briefEditor').value, 'Brief'));
$('copyChecklistBtn').addEventListener('click', () => copyText(checklistText(), 'Checklist'));
$('copyQuestionsBtn').addEventListener('click', () => copyText(questionsText(), 'Questions'));
$('copyAllBtn').addEventListener('click', () => copyText(allText(), 'Full review'));
$('copyMessageBtn').addEventListener('click', () => copyText($('messageEditor').value, 'Client message'));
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
