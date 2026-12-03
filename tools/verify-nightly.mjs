import { spawnSync } from 'node:child_process';
import { closeSync, createReadStream, mkdtempSync, openSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { stripVTControlCharacters } from 'node:util';

const logPath = join(mkdtempSync(join(tmpdir(), 'ewr-nightly-verify-')), 'verify.log');
const log = openSync(logPath, 'w');
let result;
try {
  // The fixed shell command also resolves npm.cmd on Windows.
  result = spawnSync('npm run check:nightly', { shell: true, stdio: ['ignore', log, log] });
  if (result.error) writeSync(log, `${result.error.message}\n`);
} finally {
  closeSync(log);
}

if (result.status === 0) {
  console.log('Verify Nightly passed.');
} else {
  process.exitCode = result.status ?? 1;
  const reason = result.signal ? `signal ${result.signal}` : `exit ${process.exitCode}`;
  console.error(`Verify Nightly failed (${reason}).`);
  const excerpt = await failureExcerpt(logPath);
  if (excerpt.length) console.error(excerpt.join('\n'));
}
console.log(`Log: ${logPath}`);

async function failureExcerpt(path) {
  const tail = [],
    diagnostic = [];
  let phase = '',
    errorPhase = '';
  const lines = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  for await (const raw of lines) {
    const text = stripVTControlCharacters(raw).trim();
    if (!text) continue;
    const line = text.length > 240 ? `${text.slice(0, 237)}...` : text;
    if (/^> .+@\S+ \S+$/.test(text)) phase = line;
    if (/^(?:\w*Error\b|error\b|not ok\b|FAIL(?:ED)?\b)/.test(text)) {
      diagnostic.length = 0;
      diagnostic.push(line);
      errorPhase = phase;
    } else if (diagnostic.length > 0 && diagnostic.length < 5) diagnostic.push(line);
    tail.push(line);
    if (tail.length > 8) tail.shift();
  }
  return diagnostic.length ? [...(errorPhase ? [errorPhase] : []), ...diagnostic] : tail;
}
