import { createHash } from 'node:crypto';

/**
 * A deterministic number in [0, 1) for one decision in one turn of one
 * session. The same session ID replays the same decisions, so a failing
 * session can be reproduced exactly; across many sessions the values are
 * uniform, which gives a fixed rate across a class.
 */
export function sessionRandom(sessionId: string, key: string, turn: number): number {
  const digest = createHash('sha256').update(`${sessionId}\u0000${key}\u0000${turn}`).digest();
  return digest.readUInt32BE(0) / 2 ** 32;
}
