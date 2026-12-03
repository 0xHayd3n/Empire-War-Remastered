import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { stripVTControlCharacters } from 'node:util';

const npmWrapper = /^(?:npm (?:error|ERR!)(?:\s|$)|ELIFECYCLE\b)/i;
const [log, ...extra] = process.argv.slice(2);
if (!log || extra.length || log === '--help' || log === '-h') {
  console.log('Usage: node tools/triage-nightly.mjs <Log: path from Verify Nightly>');
  process.exitCode = !extra.length && ['-h', '--help'].includes(log) ? 0 : 2;
} else {
  try {
    await triage(resolve(log));
  } catch (error) {
    console.error(`Could not read Nightly log: ${error.message}`);
    process.exitCode = 2;
  }
}

async function triage(path) {
  if (!(await stat(path)).isFile()) throw new Error(`${path} is not a regular file`);
  const { scripts } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const tail = [];
  let phase, inNightly, diagnostic, wrapper, takingExcerpt;
  let lineNumber = 0;
  const input = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  for await (const raw of input) {
    lineNumber++;
    const text = stripVTControlCharacters(raw)
      .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '')
      .trim();
    if (!text) continue;
    const line = { number: lineNumber, text };
    tail.push(line);
    if (tail.length > 6) tail.shift();
    const header = /^> \S+@\S+ ([\w:-]+)$/.exec(text);
    if (header) {
      phase = header[1];
      if (phase === 'check:nightly') inNightly = true;
      takingExcerpt = false;
      continue;
    }
    if (!diagnostic && isDiagnostic(text)) {
      diagnostic = { phase, inNightly, excerpt: [line] };
      takingExcerpt = true;
    } else {
      if (npmWrapper.test(text)) wrapper ??= { phase, inNightly, excerpt: [line] };
      if (takingExcerpt) {
        // Stop the context before another test or npm's cascading summary.
        takingExcerpt =
          diagnostic.excerpt.length < 12 && !npmWrapper.test(text) && !/^(?:not ok \d+|ok \d+|# (?:Subtest:|tests\b))/i.test(text);
        if (takingExcerpt) diagnostic.excerpt.push(line);
      }
    }
  }

  console.log(`Log: ${path}`);
  const finding = diagnostic ?? wrapper;
  if (!finding) {
    console.log('No recognizable failure in the log. This does not establish a pass; check the runner exit status.');
    if (tail.length) print(tail);
    return;
  }
  console.log(diagnostic ? 'First recognizable failure (confirm from context):' : 'Only an npm failure summary was recognized:');
  const { phase: candidatePhase, check } = nextCheck(finding, scripts);
  if (candidatePhase) console.log(`Phase: ${candidatePhase}`);
  print(finding.excerpt);
  console.log(check ? `Suggested next check (not run): ${check}` : 'No narrower check identified; inspect the log around the lines above.');
}

function isDiagnostic(text) {
  return (
    /^(?:not ok \d+\b|(?:FAIL|FAILED)(?:\s|:|$)|(?:[\w]*Error|Error \[[A-Z_]+\])(?::|\s+\[)|error(?:\s+[A-Z]+\d+)?\s*:|✘ \[ERROR\]|✗ Build failed)/i.test(
      text
    ) || /:\s+error TS\d+\b/i.test(text)
  );
}

function print(lines) {
  for (const { number, text } of lines) console.log(`  ${number}: ${text.length > 240 ? text.slice(0, 237) + '...' : text}`);
}

function nextCheck({ phase, inNightly, excerpt }, scripts) {
  // The outer npm script can run Node directly between nested npm runs, without a new header.
  const phases = inNightly && phase !== 'check:nightly' ? [phase, 'check:nightly'] : [phase];
  const paths = new Set(
    excerpt.flatMap(({ text }) => text.replaceAll('\\', '/').match(/\btools\/[\w/.-]+\.(?:mjs|cjs|js)(?![\w./-])/g) ?? [])
  );
  for (const name of phases) {
    if (!Object.hasOwn(scripts, name)) continue;
    const commands = scripts[name].split(' && ');
    for (const command of commands) {
      // Suggestions come from package.json, not the log's echoed commands.
      const match = /^node( --test)? ((?:tools\/[\w/.-]+\.(?:mjs|cjs|js) ?)+)$/.exec(command);
      if (!match) continue;
      const files = match[2].trim().split(' ');
      const file = files.find(file => paths.has(file));
      if (file) return { phase: name, check: `node${match[1] ?? ''} ${file}` };
    }
  }
  return { phase, check: Object.hasOwn(scripts, phase) && phase !== 'check:nightly' ? `npm run ${phase}` : null };
}
