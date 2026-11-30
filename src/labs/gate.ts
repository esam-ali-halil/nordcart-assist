import { createHash } from 'node:crypto';
import { agentSystemPrompt } from '../agent/prompt.ts';
import { toolSpecs } from '../agent/tools.ts';
import type { Flags } from '../app/flags.ts';
import { chatSystemPrompt } from '../app/prompts.ts';

// The release gate's fingerprint: everything that decides how NordCart behaves
// on the regression set. If any of it changes, a committed gate result no longer
// describes the code, and CI fails until the gate is run again locally.

export const GATE_THRESHOLD = 0.9;

export interface GateResult {
  pass: boolean;
  passRate: number;
  passed: number;
  total: number;
  threshold: number;
  repeat: number;
  clean: boolean;
  model: string;
  judge: string;
  hash: string;
  ranAt: string;
  failures: { test: string; failed: number; of: number }[];
}

export function gateHash(input: { flags: Flags; model: string; regressionYaml: string; docs?: string }): string {
  const fingerprint = {
    agentPrompt: agentSystemPrompt(input.flags),
    chatPrompt: chatSystemPrompt(input.flags),
    tools: toolSpecs(input.flags),
    flags: input.flags,
    model: input.model,
    regression: input.regressionYaml.replace(/\r\n/g, '\n'),
    docs: (input.docs ?? '').replace(/\r\n/g, '\n'),
  };
  return createHash('sha256').update(JSON.stringify(fingerprint)).digest('hex').slice(0, 16);
}

/** CI check: the committed result passed and still matches the code. */
export function verifyGate(result: GateResult | undefined, currentHash: string): { ok: boolean; reason: string } {
  if (!result) return { ok: false, reason: 'no evals/gate-results.json committed: run `npm run gate` locally and commit the result' };
  if (result.hash !== currentHash) {
    return { ok: false, reason: `stale gate result: it was run for ${result.hash}, the code is now ${currentHash}. Run \`npm run gate\` again and commit the result` };
  }
  if (!result.pass) return { ok: false, reason: `the committed gate run failed: ${(result.passRate * 100).toFixed(0)}% < ${result.threshold * 100}%` };
  return { ok: true, reason: `gate passed at ${(result.passRate * 100).toFixed(0)}% for ${currentHash}` };
}
