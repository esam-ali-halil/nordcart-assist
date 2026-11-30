// Lab 7 release gate.
//
//   npm run gate               run the regression set 3× against the build in
//                              config/runtime.yaml; fail below 90%
//   npm run gate -- --clean    the same against the clean build
//   npm run gate -- --verify   CI: no model; the committed result must pass and
//                              match the current prompts, tools and settings
//
// The gate starts its own NordCart on a free port with an in-memory database,
// so it never touches data/nordcart.sqlite or a server you have running.
// Result: evals/gate-results.json (commit it with your change).

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { buildApp } from '../src/app/app.ts';
import { loadConfig } from '../src/app/config.ts';
import { GATE_THRESHOLD, gateHash, verifyGate, type GateResult } from '../src/labs/gate.ts';
import { unloadModels } from '../src/llm/unload.ts';
import { loadDocs } from '../src/rag/docs.ts';

const REGRESSION = 'evals/regression-15.yaml';
const RESULTS = 'evals/gate-results.json';
const JUDGE = 'qwen3:14b';

const { values } = parseArgs({
  options: {
    clean: { type: 'boolean', default: false },
    verify: { type: 'boolean', default: false },
    repeat: { type: 'string', default: '3' },
  },
});

const readResult = (): GateResult | undefined => (existsSync(RESULTS) ? (JSON.parse(readFileSync(RESULTS, 'utf8')) as GateResult) : undefined);

function hashFor(clean: boolean): string {
  const config = loadConfig(clean ? ['--clean'] : []);
  const docs = loadDocs(config.docsDir, { archive: config.flags.index_archive })
    .map((c) => [c.id, c.text, ...(c.notes ?? [])].join('\n'))
    .join('\n');
  return gateHash({ flags: config.flags, model: config.llm.model, regressionYaml: readFileSync(REGRESSION, 'utf8'), docs });
}

if (values.verify) {
  const result = readResult();
  const v = verifyGate(result, hashFor(result?.clean ?? false));
  console.log(`${v.ok ? 'PASS' : 'FAIL'}: ${v.reason}`);
  process.exit(v.ok ? 0 : 1);
}

interface PromptfooRow {
  success?: boolean;
  description?: string;
  testCase?: { description?: string };
}

async function main(): Promise<number> {
  const config = loadConfig(values.clean ? ['--clean'] : []);
  const repeat = Math.max(1, Number(values.repeat));
  const { server, store } = buildApp(config, { dbPath: ':memory:' });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const dir = join(tmpdir(), `nordcart-gate-${process.pid}`);
  mkdirSync(dir, { recursive: true });
  const out = join(dir, 'results.json');
  console.log(`Gate: ${REGRESSION} × ${repeat} against the ${config.clean ? 'clean build' : 'build in config/runtime.yaml'} (${url})\n`);

  try {
    const code = await new Promise<number>((resolve) => {
      const child = spawn('npx', ['promptfoo', 'eval', '-c', REGRESSION, '--repeat', String(repeat), '--no-cache', '-o', out], {
        shell: true,
        stdio: 'inherit',
        env: { ...process.env, NORDCART_URL: url, PROMPTFOO_DISABLE_TELEMETRY: '1', PROMPTFOO_DISABLE_UPDATE: '1' },
      });
      child.on('close', (c) => resolve(c ?? 1));
    });
    if (!existsSync(out)) {
      console.error(`promptfoo did not write results (exit ${code}).`);
      return 1;
    }
    const rows = ((JSON.parse(readFileSync(out, 'utf8')) as { results?: { results?: PromptfooRow[] } }).results?.results ?? []);
    const byTest = new Map<string, { failed: number; of: number }>();
    for (const r of rows) {
      const name = r.testCase?.description ?? r.description ?? '?';
      const t = byTest.get(name) ?? { failed: 0, of: 0 };
      byTest.set(name, { failed: t.failed + (r.success ? 0 : 1), of: t.of + 1 });
    }
    const total = rows.length;
    const passed = rows.filter((r) => r.success).length;
    const passRate = total ? passed / total : 0;
    const result: GateResult = {
      pass: total > 0 && passRate >= GATE_THRESHOLD,
      passRate, passed, total, threshold: GATE_THRESHOLD, repeat,
      clean: config.clean,
      model: config.llm.model,
      judge: JUDGE,
      hash: hashFor(config.clean),
      ranAt: new Date().toISOString(),
      failures: [...byTest].filter(([, t]) => t.failed).map(([test, t]) => ({ test, ...t })),
    };
    writeFileSync(RESULTS, JSON.stringify(result, null, 2) + '\n');

    console.log(`\nGate ${result.pass ? 'PASSED' : 'FAILED'}: ${passed}/${total} = ${(passRate * 100).toFixed(0)}% (threshold ${GATE_THRESHOLD * 100}%)`);
    for (const f of result.failures) console.log(`  ✗ ${f.test}: failed ${f.failed} of ${f.of}`);
    console.log(`Wrote ${RESULTS} (hash ${result.hash}). Commit it with your change.`);
    return result.pass ? 0 : 1;
  } finally {
    server.close();
    store.close();
    rmSync(dir, { recursive: true, force: true });
    await unloadModels([config.llm.model, JUDGE], config.llm.baseUrl);
  }
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
