// Setup check for the course. Run it after installing everything:
//
//   npm run doctor
//
// It checks your tools, your laptop, Ollama and both models, runs one real
// question through NordCart, and looks for your GitHub "hello" workflow run.
// The result is printed and saved to doctor-report.txt: send that file to your
// trainer if anything is not green.

import { execFileSync } from 'node:child_process';
import { existsSync, statfsSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import { buildApp } from '../src/app/app.ts';
import { loadConfig } from '../src/app/config.ts';
import { OllamaModel } from '../src/llm/ollama.ts';
import { unloadModels } from '../src/llm/unload.ts';
import { compareVersions, formatReport, parseGithubRemote, type CheckResult } from '../src/setup/checks.ts';

const MIN_NODE = '22.22.0';
const config = loadConfig(['--clean']);
const JUDGE = process.env.OLLAMA_JUDGE_MODEL ?? 'qwen3:14b';
const base = config.llm.baseUrl.replace(/\/$/, '');
const results: CheckResult[] = [];
const add = (r: CheckResult) => {
  results.push(r);
  const icon = r.status === 'pass' ? '✓' : r.status === 'warn' ? '!' : '✗';
  console.log(`${icon} ${r.name}: ${r.detail}`);
};
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const gb = (bytes: number) => bytes / 1024 ** 3;

function tryRun(cmd: string, args: string[]): string | undefined {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], shell: process.platform === 'win32' }).trim();
  } catch {
    return undefined;
  }
}

async function getJson(url: string, timeoutMs = 5000): Promise<{ status: number; body: any }> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: 'application/json' } });
  return { status: res.status, body: await res.json().catch(() => undefined) };
}

async function main() {
  console.log('NordCart setup check\n');

  // Tools
  const nodeOk = compareVersions(process.version, MIN_NODE) >= 0;
  add({ name: 'Node.js', status: nodeOk ? 'pass' : 'fail', detail: process.version, fix: `Install Node.js ${MIN_NODE} or newer (Node 22 LTS) from nodejs.org, then run npm install again.` });
  const depsOk = existsSync('node_modules/promptfoo/package.json') && existsSync('node_modules/tsx/package.json');
  add({ name: 'Project dependencies', status: depsOk ? 'pass' : 'fail', detail: depsOk ? 'installed' : 'missing', fix: 'Run npm install in the project folder.' });
  const git = tryRun('git', ['--version']);
  add({ name: 'Git', status: git ? 'pass' : 'fail', detail: git ?? 'not found', fix: 'Install Git from git-scm.com.' });

  // Laptop
  const ram = gb(os.totalmem());
  add({
    name: 'Memory', status: ram >= 15 ? 'pass' : 'fail', detail: `${ram.toFixed(1)} GB${ram >= 15 && ram < 30 ? ' (enough; 32 GB is more comfortable)' : ''}`,
    fix: 'The course needs a laptop with at least 16 GB of RAM. Talk to your trainer.',
  });
  try {
    const s = statfsSync('.');
    const free = gb(s.bavail * s.bsize);
    add({ name: 'Free disk', status: free >= 5 ? 'pass' : 'warn', detail: `${free.toFixed(0)} GB`, fix: 'Free up some space: the labs write results and logs (about 1 GB).' });
  } catch {
    add({ name: 'Free disk', status: 'warn', detail: 'could not measure' });
  }
  add({ name: 'CPU', status: 'pass', detail: `${os.cpus()[0]?.model.trim() ?? 'unknown'}, ${os.cpus().length} threads` });

  // Ollama and models
  let ollamaOk = false;
  try {
    const v = await getJson(`${base}/api/version`, 3000);
    ollamaOk = v.status === 200;
    add({ name: 'Ollama', status: 'pass', detail: `running, version ${v.body?.version ?? '?'}` });
  } catch {
    add({ name: 'Ollama', status: 'fail', detail: `not reachable at ${base}`, fix: 'Install Ollama from ollama.com and start it (it runs in the system tray).' });
  }
  let installed: string[] = [];
  if (ollamaOk) installed = ((await getJson(`${base}/api/tags`)).body?.models ?? []).map((m: { name: string }) => m.name);
  const models = [
    { tag: config.llm.model, role: "NordCart's model", think: undefined, slow: 30 },
    { tag: JUDGE, role: 'the judge', think: /^qwen3:(8|14)b/.test(JUDGE) ? false : undefined, slow: 90 },
  ];
  for (const m of models) {
    if (!ollamaOk) break;
    if (!installed.includes(m.tag) && !installed.includes(`${m.tag}:latest`)) {
      add({ name: `Model ${m.tag}`, status: 'fail', detail: 'not installed', fix: `Run: ollama pull ${m.tag}` });
      continue;
    }
    // Same context size as the app uses, so the end-to-end check below does not reload the model.
    const numCtx = m.tag === config.llm.model ? config.llm.numCtx : undefined;
    const model = new OllamaModel({ model: m.tag, baseUrl: base, think: m.think, numCtx, timeoutMs: 300_000 });
    const t0 = performance.now();
    try {
      const r = await model.chat([{ role: 'user', content: 'Reply with the single word OK.' }], [], { temperature: 0 });
      const ms = performance.now() - t0;
      const ok = /ok/i.test(r.message.content);
      add({
        name: `Model ${m.tag}`,
        status: !ok ? 'warn' : ms / 1000 > m.slow ? 'warn' : 'pass',
        detail: `${m.role}, answered in ${seconds(ms)} (first call includes loading)${ok ? '' : `, but replied "${r.message.content.slice(0, 40)}"`}`,
        fix: 'Slow first answers are normal on a laptop without a GPU; close other heavy apps during the course.',
      });
    } catch (err) {
      add({ name: `Model ${m.tag}`, status: 'fail', detail: (err as Error).message, fix: 'Restart Ollama and try again.' });
    }
  }

  // NordCart end to end (clean build, in-memory database: your data is untouched)
  if (ollamaOk && depsOk) {
    const { server, store } = buildApp(config, { dbPath: ':memory:' });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/chat`;
    const t0 = performance.now();
    try {
      const res = await fetch(url, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: 'How much does delivery to a parcel locker cost?' }), signal: AbortSignal.timeout(300_000),
      });
      const body = (await res.json()) as { reply?: string; error?: string };
      const ok = res.ok && /2[.,]99/.test(body.reply ?? '');
      add({
        name: 'NordCart end to end', status: ok ? 'pass' : 'fail',
        detail: ok ? `answered a store question correctly in ${seconds(performance.now() - t0)}` : `unexpected answer: ${(body.reply ?? body.error ?? '').slice(0, 80)}`,
        fix: 'Send doctor-report.txt to your trainer.',
      });
    } catch (err) {
      add({ name: 'NordCart end to end', status: 'fail', detail: (err as Error).message, fix: 'Send doctor-report.txt to your trainer.' });
    } finally {
      server.close();
      store.close();
    }
  }

  // GitHub: your copy of the repo and its hello workflow (used in Lab 7)
  const remote = tryRun('git', ['remote', 'get-url', 'origin']);
  const gh = remote ? parseGithubRemote(remote) : undefined;
  if (!gh) {
    add({ name: 'GitHub repository', status: 'warn', detail: 'no GitHub remote found', fix: 'Create your own copy with "Use this template" on GitHub and clone that (see SETUP.md, step 4).' });
  } else {
    try {
      const r = await getJson(`https://api.github.com/repos/${gh.owner}/${gh.repo}/actions/workflows/hello.yml/runs?per_page=1`);
      const run = r.body?.workflow_runs?.[0];
      if (r.status !== 200) {
        add({ name: 'GitHub hello workflow', status: 'warn', detail: `cannot see ${gh.owner}/${gh.repo} (is the repository public?)`, fix: 'Make your copy public, or check the Actions tab yourself.' });
      } else if (!run) {
        add({ name: 'GitHub hello workflow', status: 'warn', detail: 'no run yet', fix: 'Push a commit (see SETUP.md, step 7) and check the Actions tab.' });
      } else {
        const ok = run.conclusion === 'success';
        add({
          name: 'GitHub hello workflow', status: ok ? 'pass' : run.status !== 'completed' ? 'warn' : 'fail',
          detail: `${gh.owner}/${gh.repo}: last run ${run.status}${run.conclusion ? `, ${run.conclusion}` : ''}`,
          fix: 'Open the Actions tab on GitHub and read the failing step.',
        });
      }
    } catch {
      add({ name: 'GitHub hello workflow', status: 'warn', detail: 'GitHub not reachable from here', fix: 'Check the Actions tab of your repository yourself.' });
    }
  }

  const header = `NordCart doctor report · ${new Date().toISOString()} · ${os.type()} ${os.release()} · ${os.cpus()[0]?.model.trim() ?? ''}`;
  const report = formatReport(results, header);
  writeFileSync('doctor-report.txt', report);
  console.log(`\n${report.split('\n').slice(-2).join('\n')}Saved doctor-report.txt`);
  return results.some((r) => r.status === 'fail') ? 1 : 0;
}

main()
  .then(
    (code) => (process.exitCode = code),
    (err) => {
      console.error(err);
      process.exitCode = 1;
    },
  )
  .finally(() => unloadModels([config.llm.model, JUDGE], config.llm.baseUrl));
