import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { DEFAULT_CUSTOMER_ID } from '../agent/seed.ts';
import { loadFlags, type Flags } from './flags.ts';

// Runtime configuration from .env, environment variables and CLI flags.
// Feature settings come from config/runtime.yaml (RUNTIME_CONFIG); `--clean`
// turns all of them off.

export interface AppConfig {
  port: number;
  host: string;
  dbPath: string;
  docsDir: string;
  webDir: string;
  customerId: string;
  clean: boolean;
  flags: Flags;
  llm: {
    provider: 'ollama';
    baseUrl: string;
    model: string;
    think?: boolean;
    numCtx: number;
    temperature?: number;
    timeoutMs: number;
  };
}

const optionalBool = (v: string | undefined) => (v === 'true' ? true : v === 'false' ? false : undefined);
const optionalNum = (v: string | undefined) => (v !== undefined && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);

export function loadConfig(argv: string[] = process.argv.slice(2), env: NodeJS.ProcessEnv = process.env): AppConfig {
  if (env === process.env && existsSync('.env')) process.loadEnvFile('.env');

  const { values } = parseArgs({
    args: argv,
    options: { clean: { type: 'boolean', default: false }, port: { type: 'string' } },
    allowPositionals: true,
  });

  const provider = env.LLM_PROVIDER ?? 'ollama';
  if (provider !== 'ollama') {
    throw new Error(`LLM_PROVIDER=${provider} is not available in this build. Use ollama (the free default).`);
  }

  return {
    port: optionalNum(values.port) ?? optionalNum(env.PORT) ?? 3000,
    host: env.HOST ?? '127.0.0.1',
    dbPath: env.DB_PATH ?? 'data/nordcart.sqlite',
    docsDir: env.DOCS_DIR ?? 'docs',
    webDir: env.WEB_DIR ?? 'web',
    customerId: env.CUSTOMER_ID ?? DEFAULT_CUSTOMER_ID,
    clean: values.clean ?? false,
    flags: loadFlags(env.RUNTIME_CONFIG ?? 'config/runtime.yaml', values.clean ?? false),
    llm: {
      provider: 'ollama',
      baseUrl: env.OLLAMA_BASE_URL ?? 'http://localhost:11434',
      model: env.OLLAMA_MODEL ?? 'qwen3:4b-instruct-2507-q4_K_M',
      think: optionalBool(env.OLLAMA_THINK),
      numCtx: optionalNum(env.OLLAMA_NUM_CTX) ?? 8192,
      temperature: optionalNum(env.LLM_TEMPERATURE),
      timeoutMs: (optionalNum(env.LLM_TIMEOUT_S) ?? 120) * 1000,
    },
  };
}
