// Small helpers for `npm run doctor`, kept pure so they are unit-tested.

/** -1, 0 or 1, comparing dotted versions such as "22.23.5" (a leading "v" is ignored). */
export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/, '').split('.').map(Number);
  const pb = b.replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

/** owner/repo from a GitHub remote URL (https or ssh), or undefined for anything else. */
export function parseGithubRemote(url: string): { owner: string; repo: string } | undefined {
  const m = /github\.com[:/]+([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(url.trim());
  return m ? { owner: m[1]!, repo: m[2]! } : undefined;
}

export type Status = 'pass' | 'warn' | 'fail';

export interface CheckResult {
  name: string;
  status: Status;
  detail: string;
  /** What to do about a warn or fail. */
  fix?: string;
}

export function formatReport(results: CheckResult[], header: string): string {
  const icon: Record<Status, string> = { pass: '✓', warn: '!', fail: '✗' };
  const lines = [header, ''];
  for (const r of results) {
    lines.push(`${icon[r.status]} ${r.name}: ${r.detail}`);
    if (r.fix && r.status !== 'pass') lines.push(`    → ${r.fix}`);
  }
  const fails = results.filter((r) => r.status === 'fail').length;
  const warns = results.filter((r) => r.status === 'warn').length;
  lines.push('', fails ? `NOT READY: ${fails} problem(s) to fix${warns ? `, ${warns} warning(s)` : ''}.` : `READY${warns ? ` (${warns} warning(s) worth a look)` : ''}.`);
  return lines.join('\n') + '\n';
}
