import { describe, expect, it } from 'vitest';
import { ALL_ON, CLEAN } from '../src/app/flags.ts';
import { parseCsv, parseVerdictCell, toCsv } from '../src/labs/csv.ts';
import { gateHash, verifyGate, type GateResult } from '../src/labs/gate.ts';
import { cohensKappa, kappaLabel, passK } from '../src/labs/stats.ts';

describe("Cohen's kappa", () => {
  it('matches a textbook example', () => {
    // 50 items: both yes 20, A yes/B no 5, A no/B yes 10, both no 15 → κ = 0.4
    const a = [...Array(20).fill(true), ...Array(5).fill(true), ...Array(10).fill(false), ...Array(15).fill(false)];
    const b = [...Array(20).fill(true), ...Array(5).fill(false), ...Array(10).fill(true), ...Array(15).fill(false)];
    const r = cohensKappa(a, b);
    expect(r.observed).toBeCloseTo(0.7);
    expect(r.expected).toBeCloseTo(0.5);
    expect(r.kappa).toBeCloseTo(0.4);
    expect(kappaLabel(r.kappa)).toBe('fair');
  });

  it('is 1 for perfect agreement and handles a single-valued grader', () => {
    expect(cohensKappa([true, false, true], [true, false, true]).kappa).toBe(1);
    expect(cohensKappa([true, true], [true, true]).kappa).toBe(1);
    expect(cohensKappa([true, true, false, false], [true, false, true, false]).kappa).toBeCloseTo(0);
  });

  it('rejects lists of different length', () => {
    expect(() => cohensKappa([true], [true, false])).toThrow(/length/);
  });
});

describe('pass@k and pass^k', () => {
  it('computes the unbiased estimators', () => {
    expect(passK(10, 10, 5)).toMatchObject({ passAtK: 1, passPowK: 1 });
    expect(passK(10, 0, 5)).toMatchObject({ passAtK: 0, passPowK: 0 });
    const r = passK(10, 8, 3);
    expect(r.passAtK).toBeCloseTo(1); // only 2 failures: any 3 tries include a pass
    expect(r.passPowK).toBeCloseTo(56 / 120); // C(8,3)/C(10,3)
    expect(passK(5, 4, 1)).toMatchObject({ passAtK: 0.8, passPowK: 0.8 });
  });

  it('rejects impossible inputs', () => {
    expect(() => passK(3, 2, 5)).toThrow(/k must be/);
    expect(() => passK(3, 4, 1)).toThrow(/passed trials/);
  });
});

describe('CSV', () => {
  it('reads quoted fields, commas, newlines and semicolons (Excel in Europe)', () => {
    const rows = parseCsv('id,output,human\r\n1,"Hello, ""world""\nline 2",pass\r\n2;x;fail\n');
    expect(rows).toEqual([
      { id: '1', output: 'Hello, "world"\nline 2', human: 'pass' },
      { id: '2', output: 'x', human: 'fail' },
    ]);
  });

  it('round-trips through toCsv', () => {
    const rows = [{ id: 1, text: 'a, "b"', ok: true }];
    expect(parseCsv(toCsv(rows, ['id', 'text', 'ok']))).toEqual([{ id: '1', text: 'a, "b"', ok: 'true' }]);
  });

  it('reads common ways of writing a verdict', () => {
    expect(['pass', 'Y', '1', 'TRUE', '✓'].map(parseVerdictCell)).toEqual([true, true, true, true, true]);
    expect(['fail', 'n', '0', 'false'].map(parseVerdictCell)).toEqual([false, false, false, false]);
    expect(parseVerdictCell('')).toBeUndefined();
    expect(() => parseVerdictCell('maybe')).toThrow(/cannot read/);
  });
});

describe('release gate', () => {
  const base = { flags: CLEAN, model: 'm', regressionYaml: 'tests: []\n' };
  const result = (over: Partial<GateResult>): GateResult => ({
    pass: true, passRate: 0.95, passed: 43, total: 45, threshold: 0.9, repeat: 3, clean: true,
    model: 'm', judge: 'j', hash: gateHash(base), ranAt: '', failures: [], ...over,
  });

  it('fingerprints prompts, settings, model and the regression set (line endings ignored)', () => {
    const h = gateHash(base);
    expect(gateHash({ ...base, regressionYaml: 'tests: []\r\n' })).toBe(h);
    expect(gateHash({ ...base, flags: ALL_ON })).not.toBe(h);
    expect(gateHash({ ...base, model: 'other' })).not.toBe(h);
    expect(gateHash({ ...base, regressionYaml: 'tests: [x]\n' })).not.toBe(h);
    expect(gateHash({ ...base, docs: '# Returns\n30 days' })).not.toBe(h);
  });

  it('verifies a committed result without running a model', () => {
    const h = gateHash(base);
    expect(verifyGate(result({}), h).ok).toBe(true);
    expect(verifyGate(undefined, h).reason).toMatch(/no evals\/gate-results.json/);
    expect(verifyGate(result({ hash: 'old' }), h).reason).toMatch(/stale/);
    expect(verifyGate(result({ pass: false, passRate: 0.8 }), h).reason).toMatch(/failed: 80%/);
  });
});

describe('setup check helpers', () => {
  it('compares versions', async () => {
    const { compareVersions } = await import('../src/setup/checks.ts');
    expect(compareVersions('v22.23.5', '22.22.0')).toBe(1);
    expect(compareVersions('22.21.0', '22.22.0')).toBe(-1);
    expect(compareVersions('22.22', '22.22.0')).toBe(0);
    expect(compareVersions('v24.1.0', '22.22.0')).toBe(1);
  });

  it('reads GitHub remotes', async () => {
    const { parseGithubRemote } = await import('../src/setup/checks.ts');
    expect(parseGithubRemote('https://github.com/anna/nordcart-assist.git')).toEqual({ owner: 'anna', repo: 'nordcart-assist' });
    expect(parseGithubRemote('git@github.com:anna/nordcart-assist.git')).toEqual({ owner: 'anna', repo: 'nordcart-assist' });
    expect(parseGithubRemote('https://user@github.com/anna/nordcart-assist')).toEqual({ owner: 'anna', repo: 'nordcart-assist' });
    expect(parseGithubRemote('https://gitlab.com/anna/x.git')).toBeUndefined();
  });

  it('formats a report with fixes only for problems', async () => {
    const { formatReport } = await import('../src/setup/checks.ts');
    const r = formatReport([
      { name: 'Node.js', status: 'pass', detail: 'v22.23.5', fix: 'never shown' },
      { name: 'Ollama', status: 'fail', detail: 'not reachable', fix: 'Start Ollama.' },
    ], 'header');
    expect(r).toContain('✓ Node.js: v22.23.5');
    expect(r).not.toContain('never shown');
    expect(r).toContain('→ Start Ollama.');
    expect(r).toMatch(/NOT READY: 1 problem/);
  });
});
