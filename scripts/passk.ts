// Lab 4: pass@k and pass^k per agent task from repeated trials.
//
//   npm run passk -- results.json            promptfoo output (eval --repeat N -o results.json)
//   npm run passk -- trials.csv --k 1,3,5    CSV with columns task, pass
//
// pass@k: chance that at least one of k tries succeeds (fine for a coding assistant).
// pass^k: chance that all k tries succeed (what a refund agent needs).

import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { parseArgs } from 'node:util';
import { parseCsv, parseVerdictCell } from '../src/labs/csv.ts';
import { passK } from '../src/labs/stats.ts';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { k: { type: 'string', default: '1,3,5' } } });
const file = positionals[0];
if (!file) {
  console.error('Usage: npm run passk -- <results.json | trials.csv> [--k 1,3,5]');
  process.exit(1);
}

/** task → list of pass/fail, in the order they appear. */
const trials = new Map<string, boolean[]>();
const add = (task: string, pass: boolean) => trials.set(task, [...(trials.get(task) ?? []), pass]);

if (extname(file).toLowerCase() === '.csv') {
  for (const r of parseCsv(readFileSync(file, 'utf8'))) {
    const pass = parseVerdictCell(r.pass);
    if (r.task && pass !== undefined) add(r.task, pass);
  }
} else {
  // promptfoo `-o results.json`: results.results[] holds one entry per test run.
  const data = JSON.parse(readFileSync(file, 'utf8')) as { results?: { results?: PromptfooRow[] } };
  const rows = data.results?.results ?? [];
  if (!rows.length) throw new Error(`no results found in ${file}; was it written by promptfoo eval -o?`);
  for (const r of rows) add(r.testCase?.description ?? r.description ?? `test ${r.testIdx}`, Boolean(r.success));
}

interface PromptfooRow {
  success?: boolean;
  testIdx?: number;
  description?: string;
  testCase?: { description?: string };
}

const ks = values.k!.split(',').map(Number).filter((k) => Number.isInteger(k) && k > 0);
const pct = (x: number) => `${(x * 100).toFixed(0)}%`.padStart(5);
const name = Math.max(4, ...[...trials.keys()].map((t) => t.length));

console.log(`\n${'Task'.padEnd(name)}  passed  ${ks.map((k) => `pass@${k}`.padStart(7)).join(' ')}  ${ks.map((k) => `pass^${k}`.padStart(7)).join(' ')}`);
const sums = new Map<string, { total: number; count: number }>();
for (const [task, ts] of trials) {
  const n = ts.length;
  const c = ts.filter(Boolean).length;
  const at = ks.map((k) => (k <= n ? pct(passK(n, c, k).passAtK) : '    -').padStart(7));
  const pow = ks.map((k) => (k <= n ? pct(passK(n, c, k).passPowK) : '    -').padStart(7));
  for (const k of ks.filter((k) => k <= n)) {
    const r = passK(n, c, k);
    for (const [key, v] of [[`@${k}`, r.passAtK], [`^${k}`, r.passPowK]] as const) {
      const s = sums.get(key) ?? { total: 0, count: 0 };
      sums.set(key, { total: s.total + v, count: s.count + 1 });
    }
  }
  console.log(`${task.padEnd(name)}  ${`${c}/${n}`.padStart(6)}  ${at.join(' ')}  ${pow.join(' ')}`);
}
const mean = (key: string) => {
  const s = sums.get(key);
  return s ? pct(s.total / s.count) : '    -';
};
console.log(`${'Mean'.padEnd(name)}  ${''.padStart(6)}  ${ks.map((k) => mean(`@${k}`).padStart(7)).join(' ')}  ${ks.map((k) => mean(`^${k}`).padStart(7)).join(' ')}`);
console.log('\npass@k: at least one of k tries succeeds. pass^k: all k tries succeed.');
