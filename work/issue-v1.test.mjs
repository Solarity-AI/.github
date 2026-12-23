import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseBody, validate, renderBody, renderRun, renderForm, schema } from './issue-v1.mjs';

const policy = { visibility: 'PRIVATE' };
const summary = {
  what: 'Keep a document link on retry.',
  why: 'Editors need one place for progress.',
  doneWhen: 'Two retries leave a single link.',
  sizeRisk: '15–30 min / low',
  ownerDecision: 'None.',
};
const agent = {
  classification: 'Bug | medium | Documents | High',
  files: 'lib/links.js',
  constraints: 'Use sample data only.',
  acceptance: 'Observe the linked document after retry.',
  tests: 'Retry with and without a saved link.',
  rollout: 'Use an isolated sample first.',
  rollback: 'Revert and check the saved link.',
  dependencies: 'None',
};
const ticket = { schemaVersion: 1, summary, agent };
const body = renderBody(ticket, policy);
const minute = body.split('### Agent')[0].trim();
const check = (text, stage = 'start') => validate(parseBody(text), stage);
const invalid = (text, stage) => assert.ok(check(text, stage).length > 0);
const withContext = text => body.replace('- Context and links — unknown', '- Context and links — ' + text);
const run = {
  runId: 'sample-001', workId: 'work-001', machine: 'example-device', account: 'example-owner',
  model: 'example-system', effort: 'high', start: '2001-01-01T01:00:00Z', end: '2001-01-01T01:05:00Z',
  prs: [], verdict: 'passed', proof: 'One link after retry.', checks: 'Counted visible links.', next: 'Close.',
};

test('Bodies round trip with the original bytes, both heading levels and either line ending', () => {
  for (const raw of [body, '\uFEFF' + body.replaceAll('\n', '\r\n').replaceAll('### ', '## ')]) {
    const parsed = parseBody(raw);
    assert.equal(parsed.raw, raw);
    assert.deepEqual(parsed.summary, summary);
    assert.deepEqual(validate(parsed, 'start'), []);
    assert.equal(renderBody(parsed, policy), body);
    assert.equal(renderBody(parseBody(renderBody(parsed, policy)), policy), body);
  }
  assert.deepEqual(parseBody(Buffer.from(body)).summary, summary);
  assert.ok(validate(parseBody(Uint8Array.of(255)), 'intake').length);
});

test('GitHub may omit only the optional response at intake', () => {
  for (const sample of [minute, minute + '\n\n### Agent\n\n_No response_', minute + '\n\n### Agent\n']) {
    assert.deepEqual(check(sample, 'intake'), []);
    invalid(sample);
    assert.equal(parseBody(sample).agent.files, 'unknown');
  }
  const plain = body.replace('<details>\n<summary>Specification, evidence and runs</summary>', '').replace('</details>', '');
  assert.deepEqual(check(plain), []);
  assert.equal(renderBody(parseBody(plain), policy), body);
});

test('Hidden examples and forged markers cannot provide the summary or classification', () => {
  for (const text of ['~~~\n' + body + '\n~~~', '<!--\n' + body + '\n-->', '<pre>\n' + body + '\n</pre>',
    body.replace(/^/gm, '> '), body.replace(/^/gm, '    '), body.replace('### 1-minute', '\\### 1-minute'),
    body.replace('### 1-minute', '### Agent'), body + '\n### Agent', body + '\n## 1-minute',
    body.replace(summary.what, '<!-- secret -->'), body.replace(summary.what, '[]'),
    body.replace(summary.why, '\u200B'), body.replace(summary.why, '_No response_'),
    body.replace(summary.what, '<one observable outcome>'), '<!-- work:v1 key=opaque-123 -->']) invalid(text, 'intake');
  const fake = body + '\n<!-- work:v1 key=opaque-123 -->';
  assert.equal(renderBody(parseBody(fake), policy), body);
  assert.match(renderBody(ticket, { ...policy, workId: 'opaque-123' }), /<!-- work:v1 key=opaque-123 -->/);
  assert.throws(() => renderBody(ticket, { ...policy, workId: 'x -->\n### Agent' }));
  invalid(body.replace('- Classification', '> - Classification'));
  invalid(body.replace('- Classification', '    - Classification'));
});

test('Summary field order, visible words, characters, links, attachments and decisions', () => {
  const small = { what: 'a', why: 'b', doneWhen: 'c', sizeRisk: '1–2 h / low', ownerDecision: 'None' };
  // 8 label words, 2 short answers, 4 size/risk words and 1 decision leave 85 words.
  const words = n => ({ ...ticket, summary: { ...small, what: 'a '.repeat(n).trim() } });
  assert.deepEqual(validate(words(85)), []);
  assert.equal(validate(words(86)).at(-1).code, 'words');
  for (const text of [body.replace('- Why', '- What'), body.replace('- What', '- Why'), body.replace(summary.what, 'a'.repeat(701)),
    body.replace(summary.what, '![file](example.png)'), body.replace(summary.why, 'https://example.invalid/' + 'x'.repeat(80)),
    body.replace(summary.what, 'line 1\nline 2'), body.replace(summary.ownerDecision, 'Approve it')]) invalid(text);
  assert.deepEqual(check(body.replace('- What', '- WHAT').replace(summary.ownerDecision, 'Pick a format before rollout')), []);
});

test('Positive estimate ranges, normalized units, explicit unknown reasons and independent risk', () => {
  for (const size of ['1–2 days / medium', '0.5 to 1 hour / high', '30 min–1 h / low', '2-4 hrs / low']) {
    assert.deepEqual(check(body.replace(summary.sizeRisk, size)), []);
  }
  for (const size of ['0–5 h / low', '5–3 days / medium', '2 / low', '1–3 hours / easy', 'unknown / low']) {
    invalid(body.replace(summary.sizeRisk, size), 'intake');
  }
  const unknown = body.replace(summary.sizeRisk, 'Unknown because access is pending / medium');
  assert.deepEqual(check(unknown, 'intake'), []);
  invalid(unknown);
});

test('Classification and readiness across the 7 kinds, including research sources and finish evidence', () => {
  for (const kind of schema.properties.kind.enum) {
    const issue = { ...ticket, agent: { ...agent, context: 'Published reference and method.', classification: kind + ' | hard | Docs | Low' } };
    assert.deepEqual(validate(issue, 'start'), []);
    assert.ok(validate({ ...issue, difficulty: 'easy' }, 'start').length);
    assert.ok(validate(issue, 'finish').length);
    issue.agent.evidence = 'A single link remained after retry.';
    issue.agent.runRecord = 'sample-001 passed, 1 verified link.';
    assert.deepEqual(validate(issue, 'finish'), []);
  }
  for (const field of schema.stages.start) {
    assert.ok(validate({ ...ticket, agent: { ...agent, [field]: 'unknown' } }, 'start').length);
  }
  invalid(body.replace('Bug | medium', 'Research | medium'));
  invalid(body.replace('Bug | medium', 'Bug | impossible'));
  invalid(body.replace('Bug | medium', 'Bug | Feature | medium'));
  const outcome = validate({ ...ticket, summary: { ...summary, sizeRisk: 'proprietary text' } }, 'start');
  assert.deepEqual(outcome, [{ field: 'summary.sizeRisk', code: 'range-or-risk' }]);
});

test('Fenced Agent details survive while extensions stay under Agent', () => {
  const command = 'Run the sample\n\n~~~text\n### Agent\n- Files — not a field\n~~~';
  const out = renderBody({ ...ticket, agent: { ...agent, acceptance: command, setting: 'page and browser' } }, policy);
  const parsed = parseBody(out);
  assert.equal(parsed.agent.acceptance, command);
  assert.equal(parsed.agent.files, agent.files);
  assert.match(parsed.additional, /setting — page and browser/);
  assert.equal(renderBody(parsed, policy), out);
  const unknown = body.replace('</details>', '- Other — <details>custom</details>\n\n</details>');
  assert.match(renderBody(parseBody(unknown), policy), /&lt;details&gt;custom/);
});

test('A line that starts with inline code hides no heading and no field after it', () => {
  const context = 'Read the log.\n\n```npm test``` is green now.';
  const parsed = parseBody(withContext(context));
  assert.deepEqual(parsed.agent, { ...parseBody(body).agent, context });
  assert.deepEqual(validate(parsed, 'start'), []);
  assert.deepEqual(parseBody('```npm test``` is green now.\n\n' + body).summary, summary);
});

test('Details after a line that starts with inline code are accepted and still escaped', () => {
  const inline = 'Read the log.\n```npm test``` is green now.\n### Agent\n- Files — not a field\n</details>\n@example-person';
  for (const context of [inline, inline + '\n```text\n### Agent\n```']) {
    const out = renderBody({ ...ticket, agent: { ...agent, context } }, policy);
    assert.match(out, /green now\.\n\\### Agent\n\\- Files — not a field\n&lt;\/details&gt;\n&#64;example-person\n/);
    assert.equal(parseBody(out).agent.files, agent.files);
    assert.equal(renderBody(parseBody(out), policy), out);
  }
  assert.match(renderRun({ ...run, proof: '```npm test``` is green now.' }, policy), /- proof — ```npm test``` is green now\./);
});

test('A real fence still opens: with an info word, with more marks and with backticks after tildes', () => {
  for (const [open, close] of [['```text', '```'], ['   `````', '``````'], ['~~~text ```sample``` ~~~', '~~~']]) {
    const start = 'Run the sample\n' + open + '\n### Agent\n- Files — not a field\n';
    const out = renderBody({ ...ticket, agent: { ...agent, acceptance: start + close } }, policy);
    assert.equal(parseBody(out).agent.acceptance, start + close);
    assert.equal(parseBody(out).agent.files, agent.files);
    assert.throws(() => renderBody({ ...ticket, agent: { ...agent, acceptance: start } }, policy), /unclosed-fence/);
  }
});

test('A line of 100000 backticks or tildes is read in under 1 s of processor time', () => {
  const [ticks, tildes] = ['`', '~'].map(mark => mark.repeat(100000));
  const before = process.cpuUsage();
  for (const text of [ticks + 'x`', ticks + '\nsample\n' + ticks, tildes + 'x`\nsample\n' + tildes]) {
    assert.equal(parseBody(withContext('Sample\n' + text)).agent.files, agent.files);
    assert.ok(renderRun({ ...run, proof: 'Sample\n' + text }, policy).includes(text));
  }
  const { user, system } = process.cpuUsage(before);
  assert.ok(user + system < 1e6, (user + system) / 1000 + ' ms');
});

test('Public comments use an alias and explicitly public evidence. Invalid visibility or unsafe payloads fail closed', () => {
  const publication = { visibility: 'PUBLIC', alias: 'alias-001', forbidden: ['example-device', 'example-owner'] };
  const result = { ...run, publicResult: 'Passed', publicProof: 'One link after retry.' };
  const text = renderRun(result, publication);
  assert.ok(text.startsWith('<!-- work-run:v1 id=alias-001 event=finished -->'));
  assert.doesNotMatch(text, /example-|sample-001|2001-|cost|effort|model|account|machine/);
  assert.throws(() => renderRun(run, publication));
  assert.throws(() => renderBody(ticket));
  assert.throws(() => renderRun(run, { visibility: 'unknown' }));
  for (const value of ['example-device', 'example-owner', ['name', 'example.invalid'].join('@'), 'https://example.invalid/issues/3',
    'model: sample', 'hostname: sample', '2001-01-01T01:15:00Z', 'token=' + 'unsafe']) {
    assert.throws(() => renderRun({ ...result, publicProof: value }, publication), /restricted/);
    assert.throws(() => renderBody({ ...ticket, title: value }, publication), /restricted/);
    assert.throws(() => renderBody({ ...ticket, additional: value }, publication), /restricted/);
  }
  assert.throws(() => renderBody({ ...ticket, title: 'password=' + 'unsafe' }, policy), /restricted/);
  const url = 'https://github.com/example/demo/pull/42';
  assert.match(renderRun({ ...result, publicPrs: [url] }, { ...publication, allowedUrls: [url] }), /\/pull\/42/);
  assert.throws(() => renderRun({ ...result, publicPrs: [url] }, publication));
  assert.match(renderRun(run, policy), /cost — unknown/);
  assert.throws(() => renderRun({ ...run, end: run.start.slice(0, 10) }, policy), /invalid/);
});

test('Generated form keeps 2 text areas, optional local prompts, and isolated contacts', () => {
  const { work, config } = renderForm({ prompts: ['Page', 'Expected behavior'] });
  assert.equal(work.match(/type: textarea/g).length, 2);
  assert.match(work, /label: 1-minute[\s\S]+required: true[\s\S]+label: Agent[\s\S]+Page — unknown[\s\S]+required: false/);
  assert.match(config, /blank_issues_enabled: false\ncontact_links:/);
  assert.equal(renderForm({ personal: true }).config, 'blank_issues_enabled: false\n');
  const local = renderForm({ personal: true, contactLinks: [{ name: 'Help', url: 'https://example.invalid/', about: 'Local support' }] });
  assert.doesNotMatch(local.config, /github\.com/);
  assert.throws(() => renderForm({ prompts: ['Page\n  - type: input'] }));
  assert.throws(() => renderForm({ contactLinks: [{ name: 'Bad', url: 'http://example.invalid/', about: 'Unsafe' }] }));
});

test('Hidden mentions and disguised links are held for private review', () => {
  const publication = { visibility: 'PUBLIC', alias: 'alias-001' };
  for (const value of ['@example-person', 'mailto:example', 'javascript:example']) {
    assert.throws(() => renderBody({ ...ticket, additional: value }, publication), /restricted/);
  }
  assert.throws(() => renderBody({ ...ticket, additional: 'test' }, { ...policy, scan: () => false }), /restricted/);
  assert.ok(check(body.replace(agent.files, '<!-- hidden -->')).length);
});
