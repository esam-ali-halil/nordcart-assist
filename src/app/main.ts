// Starts NordCart Assist:  npm start   (or: npm start -- --clean --port 3001)

import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';

const config = loadConfig();
const { llm } = config;
const { server, store, model, chunks } = buildApp(config);

server.listen(config.port, config.host, () => {
  console.log(`NordCart Assist on http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port}`);
  console.log(`  model ${model.id} · ${chunks.length} document chunks · database ${config.dbPath}${config.clean ? ' · clean build' : ''}`);
  const on = Object.entries(config.flags).filter(([, v]) => v).length;
  if (!config.clean) console.log(`  ${on} runtime settings on (config/runtime.yaml); npm start -- --clean turns them off`);
  void checkOllama();
});

async function checkOllama(): Promise<void> {
  try {
    const res = await fetch(`${llm.baseUrl.replace(/\/$/, '')}/api/tags`, { signal: AbortSignal.timeout(3000) });
    const tags = ((await res.json()) as { models: { name: string }[] }).models.map((m) => m.name);
    if (!tags.includes(llm.model) && !tags.includes(`${llm.model}:latest`)) {
      console.warn(`! Model ${llm.model} is not installed. Run: ollama pull ${llm.model}`);
    }
  } catch {
    console.warn(`! Cannot reach Ollama at ${llm.baseUrl}. Start the Ollama app, then try again.`);
  }
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close();
    store.close();
    process.exit(0);
  });
}
