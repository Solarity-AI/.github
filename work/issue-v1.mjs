// A read-only parser never treats a marker in submitted text as an authenticated identity.
import { readFileSync } from 'node:fs';

export const schema = JSON.parse(readFileSync(new URL('./issue-v1.json', import.meta.url), 'utf8'));
const { properties, limits, stages } = schema;
const summaryFields = Object.entries(properties.summary.properties);
const agentFields = Object.entries(properties.agent.properties);
const normalize = s => s.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
const error = (field, code) => ({ field, code });
const clean = value => typeof value === 'string' ? value.trim() : '';
const defaults = () => Object.fromEntries(agentFields.map(([k, f]) => [k, f.default ?? 'unknown']));
const parsedErrors = new WeakMap();
function draft() {
  const record = { schemaVersion: 1, summary: {}, agent: defaults(), errors: [], additional: '' };
  parsedErrors.set(record, record.errors);
  return record;
}
const empty = /^(?:_?no response_?|unknown|none yet|tbd|todo|n\/?a|not applicable|placeholder|fill me in|test|x+|[\p{P}\p{S}\s]+)$/iu;
const ghost = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/u;
const noAnswer = s => !s || empty.test(s) || empty.test(s.replace(/[*_~\x60]/g, '').trim()) || /^(?:[-*+]\s*)?\[[ xX]?\]\s*$/.test(s) || /<[^>]*>|&lt;[^;]*&gt;/i.test(s);
const bullet = /^ {0,3}[-*+]\s+(.+?)\s+—(?:[ \t]+(.*))?$/u;
const heading = /^ {0,3}#{2,3}[ \t]+(1-minute|agent)(?:[ \t]+#+)?[ \t]*$/i;
// Backticks with another backtick later on the line are inline code, not a fence. After tildes any text may follow.
// The 1st \x60 in the lookahead keeps a long run from being read again at each shorter length.
const fenceStart = /^ {0,3}(\x60{3,}(?!\x60|[^\n]*\x60)|~{3,})/;
const fold = '<details>\n<summary>Specification, evidence and runs</summary>';
const escapeHtml = s => s.replace(/&(?!(?:amp|lt|gt|#\d+);)/g, '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const decode = s => s.replace(/&(amp|lt|gt);/g, (_, key) => ({ amp: '&', lt: '<', gt: '>' })[key]);

// Keep the original line for code and context. Only a visible line may introduce a heading or field.
function linesOf(text) {
  let fence = '', comment = false, hidden = null;
  return text.split('\n').map(raw => {
    const entry = { raw, visible: '' };
    if (fence) {
      if (new RegExp('^ {0,3}' + fence[0] + '{' + fence.length + ',}\\s*$').test(raw)) fence = '';
      return entry;
    }
    if (hidden) {
      if (hidden.test(raw)) hidden = null;
      return entry;
    }
    if (!comment && /^(?: {4}|\t| {0,3}>)/.test(raw)) return entry;
    const delimiter = !comment && fenceStart.exec(raw);
    if (delimiter) {
      fence = delimiter[1];
      return entry;
    }
    let visible = '', rest = raw;
    while (rest) {
      const token = comment ? '-->' : '<!--';
      const at = rest.indexOf(token);
      if (!comment) visible += at === -1 ? rest : rest.slice(0, at);
      if (at === -1) break;
      comment = !comment;
      rest = rest.slice(at + token.length);
    }
    const block = /^ {0,3}<(pre|script|style|textarea|blockquote|code|div|table|template|span)\b/i.exec(visible);
    if (block) {
      const end = new RegExp('</' + block[1] + '\\s*>', 'i');
      if (!end.test(visible)) hidden = end;
      return entry;
    }
    entry.visible = visible;
    return entry;
  });
}

export function parseBody(text) {
  const record = draft();
  if (text instanceof Uint8Array) {
    try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(text); }
    catch { text = null; }
  }
  if (typeof text !== 'string') {
    record.errors.push(error('body', 'encoding'));
    return record;
  }
  record.raw = text;
  const body = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (body.length > limits.body) record.errors.push(error('body', 'too-long'));
  const lines = linesOf(body);
  const headings = [];
  for (const [index, line] of lines.entries()) {
    const match = heading.exec(line.visible);
    if (match) headings.push({ index, name: normalize(match[1]) });
  }
  if (headings[0]?.name !== '1-minute' || headings.length > 2 ||
      (headings.length === 2 && headings[1].name !== 'agent')) {
    record.errors.push(error('body', 'headings'));
    return record;
  }
  const [first, second] = headings;
  if (lines.slice(0, first.index).some(l => l.visible.trim() || /<details\b/i.test(l.raw))) {
    record.errors.push(error('summary', 'preamble'));
  }
  const summary = lines.slice(first.index + 1, second?.index).filter(l => l.raw.trim());
  if (summary.length !== summaryFields.length) record.errors.push(error('summary', 'line-count'));
  for (const [index, [key, field]] of summaryFields.entries()) {
    const line = summary[index];
    const match = bullet.exec(line?.visible ?? '');
    if (!match || normalize(match[1]) !== normalize(field.title) || line.visible !== line.raw) {
      record.errors.push(error('summary.' + key, 'ordered-bullet'));
    } else {
      record.summary[key] = decode(clean(match[2]));
    }
  }
  record.hasAgent = Boolean(second);
  if (!second) return record;
  const extra = [], seen = new Set();
  let current;
  for (const { raw, visible } of lines.slice(second.index + 1)) {
    if (/^\s*(?:<\/?details>|<summary>[^<>]*<\/summary>|<!-- work:v1 key=[\w-]+ -->|_No response_)\s*$/i.test(raw)) {
      current = undefined;
      continue;
    }
    if (visible.trim() === 'Additional context') {
      current = undefined;
      continue;
    }
    const match = bullet.exec(visible);
    if (match) {
      const field = agentFields.find(([, f]) => normalize(f.title) === normalize(match[1]));
      current = field?.[0];
      if (current) {
        if (seen.has(current)) record.errors.push(error('agent.' + current, 'duplicate'));
        seen.add(current);
        record.agent[current] = decode(clean(match[2]));
        continue;
      }
    }
    if (current) record.agent[current] += '\n' + decode(raw);
    else extra.push(raw);
  }
  for (const key of seen) record.agent[key] = record.agent[key].trim();
  record.additional = extra.join('\n').trim();
  return record;
}

function validSize(text, stage) {
  const [range, risk, ...rest] = text.split(/\s*\/\s*/);
  if (rest.length || !properties.risk.enum.includes(risk?.toLowerCase())) return false;
  if (stage === 'intake' && /^unknown\s*(?:[,.—:-]|\(|because\b)\s*[\p{L}\d].+/iu.test(range)) return true;
  const match = /^(\d+(?:\.\d+)?)\s*(m(?:in(?:ute)?s?)?|h(?:ou)?rs?|h|d(?:ays?)?)?\s*(?:[-–—]|to)\s*(\d+(?:\.\d+)?)\s*(m(?:in(?:ute)?s?)?|h(?:ou)?rs?|h|d(?:ays?)?)$/i.exec(range);
  if (!match) return false;
  const minutes = unit => ({ m: 1, h: 60, d: 1440 })[unit[0].toLowerCase()];
  return +match[1] > 0 && Number.isFinite(+match[3]) &&
    +match[1] * minutes(match[2] ?? match[4]) <= +match[3] * minutes(match[4]);
}

function classify(record) {
  const values = clean(record.agent?.classification).split('|').map(s => s.trim());
  return values.length === 4 ? values : [];
}

export function validate(record, stage = 'intake') {
  if (!Object.hasOwn(stages, stage)) return [error('stage', 'invalid')];
  if (!record || typeof record !== 'object') return [error('body', 'required')];
  const errors = [...(parsedErrors.get(record) ?? [])];
  if (record.schemaVersion !== 1) errors.push(error('schemaVersion', 'unsupported'));
  const visible = [];
  for (const [key, def] of summaryFields) {
    const value = clean(record.summary?.[key]);
    const field = 'summary.' + key;
    if (noAnswer(value) || ghost.test(value) || /[\r\n]|&(?:#\w+|nbsp|shy);|^\s*[-+*]?\s*\[\s*\]/i.test(value)) {
      errors.push(error(field, 'required'));
    } else if (/!\[|\/user-attachments\/|\/assets\/[a-f\d-]{16,}/i.test(value) ||
      [...value.matchAll(/https?:\/\/[^\s)]+/gi)].some(m => m[0].length > limits.link)) {
      errors.push(error(field, 'attachment-or-long-link'));
    } else if (key === 'sizeRisk' && !validSize(value, stage)) {
      errors.push(error(field, 'range-or-risk'));
    } else if (key === 'ownerDecision' && !/^none\.?$/i.test(value) &&
      !/^.+\s(?:by|before|after|on|once|when|if|until|at)\s+\S.+$/i.test(value)) {
      errors.push(error(field, 'choice-and-deadline'));
    }
    visible.push(def.title + ' — ' + value.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'));
  }
  const summary = visible.join('\n');
  if ((summary.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? []).length > limits.words) errors.push(error('summary', 'words'));
  if ([...summary].length > limits.characters) errors.push(error('summary', 'characters'));
  if (stage === 'intake') return errors;
  if (record.hasAgent === false) errors.push(error('agent', 'missing'));
  const [kind, difficulty, area, priority] = classify(record);
  const required = [...stages.start, ...(stage === 'finish' ? stages.finish : [])];
  if (kind === 'Research') required.push('context');
  for (const key of required) {
    const value = clean(record.agent?.[key]);
    if (key === 'classification') {
      if (!properties.kind.enum.includes(kind) || !properties.difficulty.enum.includes(difficulty) ||
          noAnswer(area) || !properties.priority.enum.includes(priority) ||
          [kind, difficulty, area, priority].some((v, i) => {
            const explicit = record[['kind','difficulty','area','priority'][i]];
            return explicit != null && explicit !== v;
          })) errors.push(error('agent.classification', 'invalid'));
    } else if (key === 'runRecord' && !/(?:#issuecomment-\d+|\b(?:passed|failed|complete[d]?|done|interrupted|blocked|cancell?ed|in review|verified|success)\b)/i.test(value)) {
      errors.push(error('agent.runRecord', 'final-result'));
    } else if (noAnswer(value) || /^(?:unknown|none yet)\s*(?:\n|$)/i.test(value) ||
               /^(?:n\/?a|not applicable)\s*\.?$/i.test(value)) {
      errors.push(error('agent.' + key, 'required'));
    }
  }
  return errors;
}

function refuse(field, code) {
  const failure = new Error(field + ': ' + code);
  failure.errors = [error(field, code)];
  throw failure;
}

function destination(policy) {
  const visibility = clean(policy?.visibility).toUpperCase();
  if (!['PUBLIC', 'PRIVATE'].includes(visibility)) refuse('visibility', 'unverified');
  return visibility;
}

function opaque(id) {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{5,127}$/.test(id) || id.includes('--')) {
    refuse('marker', 'invalid');
  }
  return id;
}

// The controller supplies the destination's verified URL list, restricted names and domain scanner.
// Check the exact outgoing bytes, including comments, once more after all transformations.
export function scanText(text, policy) {
  const visibility = destination(policy);
  const normalized = text.normalize('NFKC').replace(/&#(?:0*64|x0*40);/gi, '@');
  const restricted = (policy.forbidden ?? []).some(s => s && normalized.toLowerCase().includes(s.toLowerCase()));
  const secret = /(?:-----BEGIN [\w ]*PRIVATE KEY-----|\b(?:gh[pousr]_|github_pat_|sk-)[a-zA-Z0-9_-]{12,}|\bAKIA[A-Z0-9]{16}\b|(?:password|secret|token|api[_ -]?key|authorization)\s*[:=]\s*\S|[a-z]+:\/\/\S+:\S+@)/i;
  if (restricted || ghost.test(normalized) || secret.test(normalized) || /(?:javascript|data):(?:[^\s]|$)/i.test(normalized)) refuse('publication', 'restricted');
  if (visibility === 'PUBLIC') {
    const identity = /(?:\b(?:machine|hostname|host|operator|account|model|effort|cost|pid|lane)\s*[:=]|\b(?:localhost|[\w-]+\.(?:lan|local|internal|corp))\b|(?:^|\s)@[\w-]+|[\w.+-]+@[\w.-]+\.\w+|\b(?:\d{1,3}\.){3}\d{1,3}\b|\b\d{4}-\d\d-\d\d[T ]\d\d:\d\d|\/(?:Users|home)\/[^/\s]+|[A-Z]:\\Users\\|\bfile:\/\/|\b(?:USD|EUR)\s*\d|\$\d)/i;
    const links = normalized.match(/(?:[a-z][a-z+.-]*:)?\/\/[^\s<>)\]]+/gi) ?? [];
    if (/mailto:/i.test(normalized) || identity.test(normalized) || links.some(url => !url.startsWith('https://') || !policy.allowedUrls?.includes(url))) {
      refuse('publication', 'restricted');
    }
  }
  if (policy.scan && policy.scan(text) !== true) refuse('publication', 'restricted');
  return text;
}

function safeLine(s) {
  return escapeHtml(s).replace(/(^|[\s(])@(?=[\w-])/g, '$1&#64;');
}

function safeDetails(s) {
  // Retain fenced code and indentation without letting data open another section or close the fold.
  let fence = '';
  const output = s.split('\n').map(line => {
    if (fence) {
      if (new RegExp('^ {0,3}' + fence[0] + '{' + fence.length + ',}\\s*$').test(line)) fence = '';
      return line;
    }
    const delimiter = fenceStart.exec(line);
    if (delimiter) { fence = delimiter[1]; return line; }
    return safeLine(line).replace(/^( {0,3})([#>*+-])(?=\s|#)/, '$1\\$2');
  });
  if (fence) refuse('agent', 'unclosed-fence');
  return output.join('\n');
}

export function renderBody(record, policy = {}) {
  const visibility = destination(policy);
  const stage = policy.stage ?? 'start';
  const agent = { ...defaults(), ...record.agent };
  if (record.kind && !record.agent?.classification) {
    agent.classification = [record.kind, record.difficulty, record.area, record.priority ?? 'Medium'].join(' | ');
  }
  if (visibility === 'PUBLIC') {
    agent.runRecord = policy.publicRunRecord ?? 'See result comments.';
    if (policy.publicEvidence) agent.evidence = policy.publicEvidence;
  }
  const lines = ['### 1-minute'];
  for (const [key, field] of summaryFields) {
    lines.push('- ' + field.title + ' — ' + safeLine(clean(record.summary?.[key])));
  }
  lines.push('### Agent', fold);
  for (const [key, field] of agentFields) {
    lines.push('- ' + field.title + ' — ' + safeDetails(clean(agent[key])));
  }
  const extras = [record.additional, ...Object.entries(agent)
    .filter(([key]) => !Object.hasOwn(properties.agent.properties, key))
    .map(([key, value]) => key + ' — ' + (typeof value === 'string' ? value : JSON.stringify(value)))].filter(Boolean);
  if (extras.length) lines.push('Additional context\n\n' + safeDetails(extras.join('\n').replace(/^Additional context\s*\n+/, '')));
  lines.push('</details>');
  if (policy.workId != null) lines.push('<!-- work:v1 key=' + opaque(policy.workId) + ' -->');
  const text = lines.join('\n\n') + '\n';
  scanText(clean(record.title) + '\n' + text, policy);
  if (parsedErrors.get(record)?.length) {
    const [{ field, code }] = parsedErrors.get(record);
    refuse(field, code);
  }
  const checked = { ...record, agent };
  const failures = validate(checked, stage);
  if (failures.length) refuse(failures[0].field, failures[0].code);
  const readBack = parseBody(text);
  const readErrors = validate(readBack, stage);
  if (readErrors.length) refuse(readErrors[0].field, readErrors[0].code);
  return text;
}

export function renderRun(result, policy = {}) {
  const publicOutput = destination(policy) === 'PUBLIC';
  const id = opaque(publicOutput ? policy.alias : result.runId);
  if (!publicOutput && (!Number.isFinite(Date.parse(result.start)) || !Number.isFinite(Date.parse(result.end)) ||
      ![result.start, result.end].every(t => /(?:Z|[+-]\d\d:\d\d)$/.test(t)) || Date.parse(result.end) < Date.parse(result.start))) {
    refuse('run.time', 'invalid');
  }
  const fields = publicOutput ? {
    result: result.publicResult, proof: result.publicProof, prs: result.publicPrs ?? [],
  } : Object.fromEntries(schema.runKeys.map(k => [k, result[k] ?? (k === 'cost' ? 'unknown' : undefined)]));
  const lines = ['<!-- work-run:v1 id=' + id + ' event=finished -->'];
  for (const [key, value] of Object.entries(fields)) {
    if (value == null || (typeof value === 'string' && noAnswer(value.trim()) && !['cost', 'next'].includes(key))) refuse('run.' + key, 'required');
    if (key === 'prs' && (!Array.isArray(value) || value.some(s => typeof s !== 'string' || !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/.test(s)))) {
      refuse('run.prs', 'invalid');
    }
    const text = Array.isArray(value) ? value.join(', ') || 'none' :
      typeof value === 'object' ? JSON.stringify(value) : String(value);
    if (['result', 'proof', 'checks', 'verdict'].includes(key) && noAnswer(text.trim())) refuse('run.' + key, 'required');
    lines.push('- ' + key + ' — ' + safeDetails(text));
  }
  return scanText(lines.join('\n\n') + '\n', policy);
}

const contacts = [
  { name: 'Report a security vulnerability privately', url: 'https://github.com/Solarity-AI/.github/blob/main/SECURITY.md', about: 'Use private reporting for sensitive problems.' },
  { name: 'Get help', url: 'https://github.com/Solarity-AI/.github/blob/main/SUPPORT.md', about: 'Find help and support options.' },
  { name: 'Press, partnerships and apps', url: 'https://solarityai.com/', about: 'Contact the team about the company or its apps.' },
];

export function renderForm({ prompts = [], contactLinks = [], personal = false } = {}) {
  const minute = summaryFields.map(([, f]) => '        - ' + f.title + ' — ' + f.description);
  const agent = agentFields.map(([, f]) => '        - ' + f.title + ' — ' + (f.default ?? 'unknown'));
  for (const prompt of prompts) {
    if (!clean(prompt) || /[\r\n<>]/.test(prompt) || ghost.test(prompt)) refuse('prompts', 'invalid');
    agent.push('        - ' + prompt.trim() + ' — unknown');
  }
  const work = [
    'name: Track work',
    'description: Describe one outcome, its value and the check that proves it.',
    'body:',
    '  - type: markdown',
    '    attributes:',
    '      value: |',
    '        Keep the 5 lines together within 100 words, including labels.',
    '        Do not post secrets, personal details or private links.',
    '        Use the private reporting channel for sensitive problems.',
    '  - type: textarea',
    '    id: minute',
    '    attributes:',
    '      label: 1-minute',
    '      description: Replace the prompts. Use None when no decision is needed.',
    '      value: |',
    minute.join('\n\n'),
    '    validations:',
    '      required: true',
    '  - type: textarea',
    '    id: agent',
    '    attributes:',
    '      label: Agent',
    '      description: Add any facts you know. A maintainer can fill the rest.',
    '      value: |',
    agent.join('\n\n'),
    '    validations:',
    '      required: false',
    '',
  ].join('\n');
  const links = personal ? [] : [...contacts];
  for (const link of contactLinks) {
    if (![link?.name, link?.url, link?.about].every(s => clean(s) && !/[\r\n]/.test(s)) ||
        !/^https:\/\/[^\s@]+$/.test(link.url)) refuse('contactLinks', 'invalid');
    if (!links.some(l => l.url === link.url)) links.push(link);
  }
  const config = ['blank_issues_enabled: false'];
  if (links.length) config.push('contact_links:');
  for (const link of links) {
    const scalar = s => contacts.includes(link) ? s : JSON.stringify(s);
    config.push('  - name: ' + scalar(link.name), '    url: ' + scalar(link.url), '    about: ' + scalar(link.about));
  }
  return { work, config: config.join('\n') + '\n' };
}
