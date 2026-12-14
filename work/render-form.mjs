import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderForm } from './issue-v1.mjs';

// The default switch is a separate change. Before publication verify against the approved bytes.
// Once either new file appears require both of them and reject competing templates.
const expected = {
  work: '79cec7bb9dea789e2d0372ddd9b2af705496d9e1af631ebcb0d9e429d7d5d824',
  config: 'e4de2b0ad46058d216d2adbf0122e3955db75d3fc4b92d693158e4937bdc113c',
};
const [command, output, ...extra] = process.argv.slice(2);
const root = fileURLToPath(new URL('../', import.meta.url));
const destination = output ?? join(root, '.github', 'ISSUE_TEMPLATE');
const files = Object.entries(renderForm());
if (extra.length || (command !== '--check' && !(command === '--output' && output))) {
  console.error('Usage: node work/render-form.mjs --check [directory] | --output directory');
  process.exitCode = 2;
} else if (command === '--output') {
  mkdirSync(destination, { recursive: true });
  for (const [name, content] of files) writeFileSync(join(destination, name + '.yml'), content, { flag: 'wx' });
} else {
  const compare = Boolean(output) || existsSync(destination);
  for (const [name, content] of files) {
    const file = join(destination, name + '.yml');
    if (createHash('sha256').update(content).digest('hex') !== expected[name] ||
        (compare && (!existsSync(file) || readFileSync(file, 'utf8') !== content))) {
      console.error(name + '.yml differs from the approved form');
      process.exitCode = 1;
    }
  }
  if (compare && !output && existsSync(join(root, 'ISSUE_TEMPLATE'))) {
    console.error('Competing root issue templates');
    process.exitCode = 1;
  }
  if (!process.exitCode) console.log(compare ? 'Verified both generated files.' : 'Verified both approved previews. Default unchanged.');
}
