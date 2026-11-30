// Lab 3: how far do two graders agree? Usually your own labels vs. the judge's.
//
//   npm run kappa -- outputs/lab3-set.csv --with outputs/lab3-judge.csv
//        your labels (column human) against the recorded judge (column judge)
//   npm run kappa -- my-labels.csv --a alice --b bob
//        two graders in one sheet
//
// Files need an `id` column; --with adds the other file's columns by id. Rows
// where either grader is blank are skipped (so a half-labelled sheet works).

import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { parseCsv, parseVerdictCell } from '../src/labs/csv.ts';
import { cohensKappa, kappaLabel } from '../src/labs/stats.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { a: { type: 'string', default: 'human' }, b: { type: 'string', default: 'judge' }, with: { type: 'string' } },
});

const file = positionals[0];
if (!file) {
  console.error('Usage: npm run kappa -- <file.csv> [--with other.csv] [--a human] [--b judge]');
  process.exit(1);
}

const colA = values.a!.toLowerCase();
const colB = values.b!.toLowerCase();
const rows = parseCsv(readFileSync(file, 'utf8'));
if (values.with) {
  const extra = new Map(parseCsv(readFileSync(values.with, 'utf8')).map((r) => [r.id, r]));
  for (const r of rows) Object.assign(r, { ...extra.get(r.id ?? ''), ...Object.fromEntries(Object.entries(r).filter(([, v]) => v !== '')) });
}
if (rows.length && !(colA in rows[0]!) ) throw new Error(`no column "${colA}" in ${file}`);
if (rows.length && !(colB in rows[0]!)) throw new Error(`no column "${colB}" in ${file}`);

const a: boolean[] = [];
const b: boolean[] = [];
const disagreements: string[] = [];
let skipped = 0;
for (const [i, r] of rows.entries()) {
  const x = parseVerdictCell(r[colA]);
  const y = parseVerdictCell(r[colB]);
  if (x === undefined || y === undefined) {
    skipped++;
    continue;
  }
  a.push(x);
  b.push(y);
  if (x !== y) disagreements.push(`${r.id ?? `row ${i + 2}`} (${colA}: ${x ? 'pass' : 'fail'}, ${colB}: ${y ? 'pass' : 'fail'})`);
}

const r = cohensKappa(a, b);
const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
console.log(`\n${r.n} items compared${skipped ? ` (${skipped} skipped: blank verdict)` : ''}\n`);
console.log(`                ${colB} pass   ${colB} fail`);
console.log(`${(colA + ' pass').padEnd(14)}  ${String(r.table.bothPass).padStart(9)}   ${String(r.table.aPassBFail).padStart(9)}`);
console.log(`${(colA + ' fail').padEnd(14)}  ${String(r.table.aFailBPass).padStart(9)}   ${String(r.table.bothFail).padStart(9)}`);
console.log(`\nObserved agreement   ${pct(r.observed)}`);
console.log(`Chance agreement     ${pct(r.expected)}`);
console.log(`Cohen's kappa        ${r.kappa.toFixed(2)}  (${kappaLabel(r.kappa)})`);
if (disagreements.length) {
  console.log(`\nDisagreements (${disagreements.length}) — read these before trusting either grader:`);
  for (const d of disagreements) console.log(`  - ${d}`);
}
