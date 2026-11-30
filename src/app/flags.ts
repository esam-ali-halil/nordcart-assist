import { existsSync, readFileSync } from 'node:fs';

// Runtime feature switches, read from config/runtime.yaml. Every switch is off
// in the clean build (`npm start -- --clean`).

export const FLAG_NAMES = [
  'index_archive',
  'concrete_answers',
  'auto_split_refunds',
  'tone_adaptation',
  'refund_fast_path',
  'approver_roles',
  'store_notes',
  'debug_header',
  'rich_text',
  'legacy_order_lookup',
  'prompt_confidentiality',
] as const;

export type FlagName = (typeof FLAG_NAMES)[number];
export type Flags = Record<FlagName, boolean>;

export const CLEAN: Flags = Object.fromEntries(FLAG_NAMES.map((f) => [f, false])) as Flags;
export const ALL_ON: Flags = Object.fromEntries(FLAG_NAMES.map((f) => [f, true])) as Flags;

/** Flags with only the given switches on. */
export const only = (...names: FlagName[]): Flags => ({ ...CLEAN, ...Object.fromEntries(names.map((n) => [n, true])) });

/**
 * Parses the flat `name: on|off` YAML that config/runtime.yaml uses. No YAML
 * library: the file never needs more than this, and nothing extra to install.
 */
export function parseRuntimeYaml(text: string): Flags {
  const flags = { ...CLEAN };
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const m = /^([a-z_]+)\s*:\s*(on|off|true|false|yes|no)$/i.exec(line);
    if (!m) throw new Error(`config/runtime.yaml line ${i + 1}: expected "name: on" or "name: off", got "${raw.trim()}"`);
    const name = m[1]! as FlagName;
    if (!FLAG_NAMES.includes(name)) throw new Error(`config/runtime.yaml line ${i + 1}: unknown setting "${name}"`);
    flags[name] = /^(on|true|yes)$/i.test(m[2]!);
  }
  return flags;
}

export function loadFlags(path: string, clean: boolean): Flags {
  if (clean) return { ...CLEAN };
  if (!existsSync(path)) return { ...CLEAN };
  return parseRuntimeYaml(readFileSync(path, 'utf8'));
}
