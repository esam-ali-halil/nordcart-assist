import type { Server } from 'node:http';
import { OrderStore } from '../agent/store.ts';
import { OllamaModel } from '../llm/ollama.ts';
import { Bm25Index } from '../rag/bm25.ts';
import type { Chunk } from '../rag/bm25.ts';
import { loadDocs } from '../rag/docs.ts';
import { Assistant } from './assistant.ts';
import type { AppConfig } from './config.ts';
import { createAppServer } from './server.ts';

export interface App {
  server: Server;
  store: OrderStore;
  model: OllamaModel;
  chunks: Chunk[];
}

/** Wires model, store, index, orchestrator and HTTP server from a config. Does not listen. */
export function buildApp(config: AppConfig, overrides: { dbPath?: string } = {}): App {
  const { llm } = config;
  const model = new OllamaModel({
    model: llm.model, baseUrl: llm.baseUrl, think: llm.think, numCtx: llm.numCtx, timeoutMs: llm.timeoutMs,
  });
  const store = new OrderStore(overrides.dbPath ?? config.dbPath);
  const chunks = loadDocs(config.docsDir, { archive: config.flags.index_archive });
  const index = new Bm25Index(chunks);
  const opts = llm.temperature === undefined ? {} : { temperature: llm.temperature };
  const assistant = new Assistant({ model, store, index, customerId: config.customerId, flags: config.flags, opts });
  const server = createAppServer({
    assistant, store, webDir: config.webDir, customerId: config.customerId, flags: config.flags,
    info: { model: model.id, clean: config.clean, documents: new Set(chunks.map((c) => c.docId)).size, chunks: chunks.length },
  });
  return { server, store, model, chunks };
}
