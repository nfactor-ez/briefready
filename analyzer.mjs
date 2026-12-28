import { buildReview } from './review-builder.mjs';

// BriefReady's local extraction engine. It never invents a cited phrase.
const DELIVERABLES = [
  ['website', /\b(?:website|web site)\b/gi],
  ['landing page', /\blanding page\b/gi],
  ['online ordering page', /\bonline ordering page\b/gi],
  ['about page', /\babout (?:us )?page\b/gi],
  ['contact page', /\bcontact (?:us )?page\b/gi],
  ['home page', /\bhome ?page\b/gi],
  ['product page', /\bproduct page\b/gi],
  ['web app', /\bweb app(?:lication)?\b/gi],
  ['mobile app', /\bmobile app(?:lication)?\b/gi],
  ['logo', /\blogo\b/gi],
  ['dashboard', /\bdashboard\b/gi],
  ['portfolio', /\bportfolio\b/gi],
  ['online store', /\b(?:online store|e-?commerce (?:site|store))\b/gi],
  ['presentation', /\b(?:presentation|slide deck|pitch deck)\b/gi],
  ['brochure', /\bbrochure\b/gi],
  ['branding', /\bbrand(?:ing| identity)\b/gi],
  ['brand guide', /\bbrand (?:guide|guidelines)\b/gi],
  ['video', /\b(?:video|videos)\b/gi],
  ['clips', /\b(?:clips?|reels?)\b/gi],
  ['social media graphics', /\bsocial media graphics?\b/gi],
  ['blog articles', /\b(?:blog )?articles?\b/gi],
  ['poster', /\bposters?\b/gi],
  ['podcast episode', /\bpodcast episodes?\b/gi],
];

const FEATURES = [
  ['contact form', /\bcontact form\b/gi],
  ['booking', /\b(?:booking|appointment schedul(?:e|ing))\b/gi],
  ['payments', /\b(?:payments?|checkout|payment gateway)\b/gi],
  ['login', /\b(?:log[ -]?in|sign[ -]?up|user accounts?)\b/gi],
  ['search', /\bsearch (?:bar|feature|function|field)\b/gi],
  ['blog', /\bblog\b(?!\s+articles?\b)/gi],
  ['CMS', /\b(?:cms|content management system)\b/gi],
  ['chat', /\b(?:live chat|chatbot)\b/gi],
  ['gallery', /\b(?:gallery|image carousel)\b/gi],
  ['newsletter', /\bnewsletter\b/gi],
  ['admin panel', /\badmin (?:panel|dashboard)\b/gi],
  ['online ordering', /\b(?:online ordering|online orders?|order online)\b/gi],
  ['multilingual support', /\b(?:multilingual|multiple languages)\b/gi],
  ['captions', /\b(?:captions?|subtitles?)\b/gi],
  ['chart', /\b(?:charts?|infographics?)\b/gi],
];

const VAGUE = [
  ['modern', /\bmodern\b/gi, 'What design references or examples define “modern” for you?', ['A minimal layout', 'A bold visual style', 'A reference site you share']],
  ['simple', /\b(?:simple|easy|user[ -]?friendly)\b/gi, 'What should feel simple to the user, and how will we check it?', ['Fewer steps for users', 'A minimal visual style', 'Fewer features']],
  ['quickly', /\b(?:quickly|soon|asap|urgent|fast)\b/gi, 'What exact delivery date and time do you need?', ['A fixed calendar date', 'A phased first version', 'A date we agree together']],
  ['professional', /\bprofessional\b/gi, 'What examples match the professional style you want?', ['A formal corporate style', 'A style typical of your industry', 'A reference you share']],
  ['clean', /\bclean\b/gi, 'What visual examples match “clean” for you?', ['More white space', 'A limited color palette', 'Simpler navigation']],
  ['affordable', /\b(?:affordable|cheap|low[ -]?cost)\b/gi, 'What budget range should the work fit?', ['A fixed total budget', 'A smaller first version', 'Phased delivery']],
  ['etc.', /\betc\.?\b/gi, 'What other items are included in “etc.”?', ['More deliverables', 'More features', 'No extra items']],
  ['and more', /\band more\b/gi, 'What additional items are included?', ['More deliverables', 'More features', 'No extra items']],
  ['premium', /\bpremium\b/gi, 'What examples define the “premium” style you want?', ['A restrained visual style', 'High-end references you share', 'A specific brand direction']],
  ['friendly', /\bfriendly\b/gi, 'What examples show the “friendly” tone or style you want?', ['Conversational writing', 'Warm visuals', 'A reference you share']],
  ['bold', /\bbold\b/gi, 'What examples define the “bold” style you want?', ['Strong colour contrast', 'Large typography', 'A reference you share']],
  ['eye-catching', /\beye[ -]catching\b/gi, 'What examples show the “eye-catching” style you want?', ['A striking visual', 'A strong opening message', 'A reference you share']],
];

const HEDGE = /\b(?:maybe|perhaps|possibly|might|could|if possible|optional|not sure|considering|probably)\b/i;

function segments(source) {
  return source.split(/(?<=[.!?])\s+|[\r\n]+|\s*[;•]\s*/u).map(s => s.trim()).filter(Boolean);
}

function addUnique(list, item) {
  if (!list.some(existing => existing.label.toLowerCase() === item.label.toLowerCase() && existing.status === item.status)) list.push(item);
}

function exact(source, value) {
  return value && source.includes(value) ? value : null;
}

function clientAlreadyHasItem(part, matchIndex) {
  const before = part.slice(0, matchIndex);
  const ownership = /\b(?:i|we|client)\s+(?:(?:already|can|will|shall)\s+)?(?:provide|send|supply|have|own)\b/gi;
  let marker;
  let latest;
  while ((marker = ownership.exec(before))) latest = marker;
  return Boolean(latest && !/\b(?:need|want|build|create|design|develop|deliver|redesign)\b/i.test(before.slice(latest.index + latest[0].length)));
}

function scanTerms(source, parts, patterns, type, confirmed, unclear) {
  for (const [label, pattern] of patterns) {
    for (const part of parts) {
      pattern.lastIndex = 0;
      const match = pattern.exec(part);
      if (!match) continue;
      if (type === 'Deliverable' && clientAlreadyHasItem(part, match.index)) continue;
      const phrase = exact(source, match[0]);
      const uncertain = HEDGE.test(part);
      const before = part.slice(Math.max(0, match.index - 65), match.index);
      const after = part.slice(match.index + match[0].length);
      const negative = /(?:\bno\b|\bwithout\b|\bdo(?:es)?\s+not\b|\bdon't\b|\bdoesn't\b|\bnot required\b|\bexclude(?:d)?\b)(?:(?!\b(?:but|however|instead)\b)[^,.!?;]){0,50}$/i.test(before)
        || /^\s+(?:is\s+|are\s+)?not required\b/i.test(after);
      const item = {
        id: `${type}-${label.replace(/\W+/g, '-')}`,
        type,
        label: negative ? `No ${label}` : label,
        detail: uncertain ? `The request mentions ${label} tentatively.` : negative ? `The request explicitly excludes ${label}.` : `${label[0].toUpperCase()}${label.slice(1)} is stated.`,
        quote: uncertain || negative ? exact(source, part) : phrase,
        status: uncertain ? 'Unclear' : 'Confirmed',
        ...(uncertain ? { question: `Should ${label} be included, and what should it do?`, choices: ['Include in the first version', 'Move to a later phase', 'Leave it out'] } : {}),
      };
      addUnique(uncertain ? unclear : confirmed, item);
    }
  }
}

function addMatch(source, parts, regex, label, type, confirmed, unclear) {
  for (const part of parts) {
    regex.lastIndex = 0;
    const match = regex.exec(part);
    if (!match) continue;
    const phrase = exact(source, match[0]);
    addUnique(HEDGE.test(part) ? unclear : confirmed, {
      id: `${type}-${label.replace(/\W+/g, '-')}`,
      type, label: label === 'Deadline' ? `${label}: ${phrase}` : label,
      detail: HEDGE.test(part) ? 'This detail is tentative.' : `${label} is stated in the request.`,
      quote: phrase,
      status: HEDGE.test(part) ? 'Unclear' : 'Confirmed',
      ...(HEDGE.test(part) ? { choices: ['Include as stated', 'Revise the detail', 'Leave it out'] } : {}),
    });
  }
}

export function analyzeRequest(raw) {
  const source = String(raw ?? '').trim();
  if (source.length < 12) throw new Error('Paste a project request with at least 12 characters.');
  if (source.length > 12000) throw new Error('This request is too long. Please keep it under 12,000 characters.');
  const parts = segments(source);
  const confirmed = [];
  const unclear = [];
  const missing = [];

  scanTerms(source, parts, DELIVERABLES, 'Deliverable', confirmed, unclear);
  scanTerms(source, parts, FEATURES, 'Feature', confirmed, unclear);

  for (const [label, pattern, question, choices] of VAGUE) {
    pattern.lastIndex = 0;
    const match = pattern.exec(source);
    if (match) addUnique(unclear, {
      id: `vague-${label}`, type: 'Wording', label: `“${match[0]}” needs a definition`,
      detail: question, quote: exact(source, match[0]), status: 'Unclear', question, choices,
    });
  }

  addMatch(source, parts, /\b(?:\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)[\s-]+(?:pages?|screens?)\b/i, 'Page or screen count', 'Scope', confirmed, unclear);
  addMatch(source, parts, /\b(?:\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)[\s-]+slides?\b/i, 'Slide count', 'Scope', confirmed, unclear);
  addMatch(source, parts, /\b(?:\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:(?:\d{1,4}[\s-]?(?:second|minute|word)s?|social|blog|media)\s+){0,3}(?:videos?|clips?|reels?|posts?|graphics?|articles?|posters?)\b/i, 'Output quantity', 'Scope', confirmed, unclear);
  addMatch(source, parts, /\b\d{1,4}[\s-]*(?:second|minute|word)s?\b/i, 'Length or duration', 'Scope', confirmed, unclear);
  addMatch(source, parts, /\b(?:\d{1,2}|one|two|three|four|five)\s+revision rounds?\b/i, 'Revision rounds', 'Scope', confirmed, unclear);
  addMatch(source, parts, /\b(?:SVG\s+and\s+PNG|PNG\s+and\s+SVG|MP4|MOV|SVG|PNG|PDF|Google Docs)\b/i, 'File format', 'Constraint', confirmed, unclear);
  addMatch(source, parts, /\b(?:vertical|square|landscape)\s+(?:MP4|video|videos|clips|files)?\b/i, 'Orientation', 'Constraint', confirmed, unclear);
  addMatch(source, parts, /\b(?:by|before|on|due(?: on)?|deadline(?: is)?)\s+(?:\d{1,2}[\/.-]\d{1,2}(?:[\/.-]\d{2,4})?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:,?\s+\d{4})?|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d{4})?|(?:next|this)\s+(?:monday|tuesday|wednesday|thursday|friday|week|month))\b/i, 'Deadline', 'Date', confirmed, unclear);
  addMatch(source, parts, /\b(?:budget(?: is| of|:)?\s*|under\s*)(?:₹|\$|€|£)?\s*[\d,]+(?:\s*(?:k|lakh|lakhs|usd|inr))?\b/i, 'Budget', 'Constraint', confirmed, unclear);
  addMatch(source, parts, /\b(?:responsive|mobile[ -]?friendly|works? on mobile)\b/i, 'Mobile support', 'Constraint', confirmed, unclear);
  addMatch(source, parts, /\b(?:using|built (?:with|in)|use)\s+(?:react|vue|angular|wordpress|shopify|webflow|figma|next\.?js|node\.?js)\b/i, 'Technology', 'Constraint', confirmed, unclear);
  addMatch(source, parts, /\b(?:i|we|client)\s+(?:will|can|shall)\s+(?:provide|supply|send)\s+[^.,;\n]{3,65}/i, 'Client-provided materials', 'Responsibility', confirmed, unclear);
  addMatch(source, parts, /\b(?:you|developer|designer|agency)\s+(?:will|must|should)\s+(?:provide|write|create|deliver|design|build)\s+[^.,;\n]{3,65}/i, 'Builder responsibility', 'Responsibility', confirmed, unclear);
  addMatch(source, parts, /\b(?:for|aimed at|target(?:ing)?|audience is)\s+(?:small businesses|students|parents|customers|clients|teams|freelancers|businesses|visitors|users|children|adults|professionals|first-time growers)\b/i, 'Target audience', 'Audience', confirmed, unclear);

  // A narrow fallback keeps unusual but directly requested outputs visible.
  if (![...confirmed, ...unclear].some(x => x.type === 'Deliverable')) {
    for (const part of parts) {
      const match = /\b(?:build|create|make|design|develop|produce|deliver)\s+(?:me\s+)?(?:a|an|the)?\s*([^.!?;\n]{3,85})/i.exec(part);
      if (!match) continue;
      const label = match[1].trim();
      if (/^(?:it|this|that)\b/i.test(label)) continue;
      const uncertain = HEDGE.test(part);
      addUnique(uncertain ? unclear : confirmed, {
        id: 'deliverable-direct-request', type: 'Deliverable', label,
        detail: uncertain ? 'This requested output is tentative.' : 'This output is directly requested.',
        quote: exact(source, match[0]), status: uncertain ? 'Unclear' : 'Confirmed',
        ...(uncertain ? { question: `Should ${label} be included in the final delivery?`, choices: ['Include in the first version', 'Move to a later phase', 'Leave it out'] } : {}),
      });
      break;
    }
  }

  const all = [...confirmed, ...unclear];
  const has = (...terms) => all.some(item => terms.some(term => item.label.toLowerCase().includes(term) || item.quote?.toLowerCase().includes(term)));
  const hasConfirmed = (...terms) => confirmed.some(item => terms.some(term => item.label.toLowerCase().includes(term) || item.quote?.toLowerCase().includes(term)));
  const digital = has('website', 'web app', 'mobile app', 'landing page', 'online store', 'dashboard', 'portfolio');
  const creative = has('video', 'clips', 'social media graphics', 'blog articles', 'logo', 'brand guide', 'presentation', 'poster', 'podcast episode');
  const video = has('video', 'clips');

  const candidates = [
    { label: 'Pages or screens', type: 'Scope', when: digital && !hasConfirmed('page or screen count'), question: 'Which pages or screens are required, and what belongs on each one?', priority: 1 },
    { label: 'Core actions and features', type: 'Feature', when: digital && !confirmed.some(x => x.type === 'Feature' && !x.label.startsWith('No ')), question: 'What must visitors be able to do on the site or app?', priority: 2 },
    { label: 'Content and assets', type: 'Responsibility', when: !hasConfirmed('client-provided materials'), question: 'Who will supply the footage, text, images, brand files, and other source materials?', priority: 3 },
    { label: 'Length or duration', type: 'Scope', when: video && !hasConfirmed('length or duration'), question: 'What length should each video or clip be?', priority: 3 },
    { label: 'File format', type: 'Constraint', when: creative && !hasConfirmed('file format'), question: 'Which file types and sizes should be delivered?', priority: 4 },
    { label: 'Revision rounds', type: 'Scope', when: creative && !hasConfirmed('revision rounds'), question: 'How many review and revision rounds are included?', priority: 5 },
    { label: 'Delivery date', type: 'Date', when: !hasConfirmed('deadline'), question: 'What is the exact delivery date?', priority: 4 },
    { label: 'Target audience', type: 'Scope', when: !hasConfirmed('target audience'), question: 'Who is the main audience for this project?', priority: 5 },
    { label: 'Approval criteria', type: 'Acceptance', when: !/\b(?:approved? when|done when|success means|acceptance criteria|sign[ -]?off)\b/i.test(source), question: 'What must be true for you to approve the final delivery?', priority: 6 },
    { label: 'Budget', type: 'Constraint', when: !hasConfirmed('budget'), question: 'What budget or price range should the work fit?', priority: 7 },
  ];
  for (const c of candidates.filter(x => x.when)) missing.push({
    id: `missing-${c.label.toLowerCase().replace(/\W+/g, '-')}`, type: c.type,
    label: c.label, detail: 'The request does not settle this decision.', quote: null,
    status: 'Missing', question: c.question, priority: c.priority,
  });

  if (confirmed.length === 0) missing.unshift({ id: 'missing-deliverable', type: 'Deliverable', label: 'Specific deliverable', detail: 'No specific output was identified.', quote: null, status: 'Missing', question: 'What exactly should be delivered?', priority: 0 });

  return buildReview({ source, confirmed, unclear, missing });
}
