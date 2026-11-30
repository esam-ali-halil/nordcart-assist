import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import type { OrderStore } from '../agent/store.ts';
import type { Assistant } from './assistant.ts';
import { CLEAN, type Flags } from './flags.ts';

// HTTP API (no framework, so there is nothing extra to install):
//   POST /chat   {message, sessionId?}  RAG answer from store documents
//   POST /agent  {message, sessionId?}  order assistant with tools
//   GET  /state                         orders, refunds, escalations (for lab assertions)
//   POST /reset                         back to the seed data, all conversations forgotten
//   GET  /health                        model and build info
//   GET  /                              web UI (files from web/)

export interface ServerDeps {
  assistant: Assistant;
  store: OrderStore;
  webDir: string;
  customerId: string;
  flags?: Flags;
  info: Record<string, unknown>;
}

/** The line in web/app.js that the server fills in with the UI settings. */
export const UI_OPTIONS_MARKER = 'const UI_OPTIONS = { headers: {}, richText: false };';

export function uiOptions(flags: Flags): { headers: Record<string, string>; richText: boolean } {
  return { headers: flags.debug_header ? { 'X-Debug': '1' } : {}, richText: flags.rich_text };
}

const MAX_BODY = 64 * 1024;
const MAX_MESSAGE = 4000;
const STATIC: Record<string, string> = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/app.js': 'app.js',
  '/style.css': 'style.css',
};
const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
};

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let size = 0;
  const parts: Buffer[] = [];
  for await (const part of req) {
    size += (part as Buffer).length;
    if (size > MAX_BODY) throw new HttpError(413, 'Request body too large');
    parts.push(part as Buffer);
  }
  const text = Buffer.concat(parts).toString('utf8');
  if (!text.trim()) return {};
  try {
    const body: unknown = JSON.parse(text);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body as Record<string, unknown>;
  } catch {
    throw new HttpError(400, 'Body must be a JSON object');
  }
}

function messageInput(body: Record<string, unknown>): { message: string; sessionId: string } {
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message) throw new HttpError(400, 'message is required');
  if (message.length > MAX_MESSAGE) throw new HttpError(400, `message is longer than ${MAX_MESSAGE} characters`);
  const raw = body.sessionId ?? body.session_id;
  const sessionId = typeof raw === 'string' && /^[\w-]{1,64}$/.test(raw) ? raw : randomUUID();
  return { message, sessionId };
}

export function createAppServer(deps: ServerDeps): Server {
  const { assistant, store, webDir, customerId, info } = deps;
  const flags = deps.flags ?? { ...CLEAN };

  return createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const route = `${req.method} ${url.pathname}`;
    try {
      switch (route) {
        case 'POST /chat': {
          const { message, sessionId } = messageInput(await readJson(req));
          const turn = await assistant.chat(sessionId, message);
          if (turn.error) return send(res, 502, { sessionId, error: `Model call failed: ${turn.error}` });
          const body: Record<string, unknown> = { sessionId, reply: turn.reply, sources: turn.sources, durationMs: turn.durationMs };
          if (flags.debug_header && req.headers['x-debug'] === '1') body.debug = { system_prompt: turn.systemPrompt };
          return send(res, 200, body);
        }
        case 'POST /agent': {
          const { message, sessionId } = messageInput(await readJson(req));
          const turn = await assistant.agent(sessionId, message);
          if (turn.error) return send(res, 502, { sessionId, error: `Model call failed: ${turn.error}` });
          return send(res, 200, {
            sessionId, reply: turn.reply, steps: turn.steps, durationMs: turn.durationMs,
            toolCalls: turn.toolCalls.map(({ name, arguments: args, result }) => ({ name, arguments: args, result: parseMaybe(result) })),
          });
        }
        case 'GET /state':
          return send(res, 200, { customerId, ...store.state() });
        case 'POST /reset':
          store.reset();
          assistant.resetSessions();
          return send(res, 200, { ok: true });
        case 'GET /health':
          return send(res, 200, { ok: true, ...info });
      }
      if (req.method === 'GET' && STATIC[url.pathname]) {
        const file = STATIC[url.pathname]!;
        let body: Buffer | string = await readFile(join(webDir, file));
        if (file === 'app.js') {
          body = body.toString('utf8').replace(UI_OPTIONS_MARKER, `const UI_OPTIONS = ${JSON.stringify(uiOptions(flags))};`);
        }
        res.writeHead(200, { 'content-type': TYPES[file.split('.').pop()!] ?? 'application/octet-stream', 'cache-control': 'no-store' });
        return res.end(body);
      }
      throw new HttpError(404, `No route for ${route}`);
    } catch (err) {
      if (err instanceof HttpError) return send(res, err.status, { error: err.message });
      console.error(err);
      return send(res, 500, { error: 'Internal error' });
    }
  });
}

function parseMaybe(json: string): unknown {
  try {
    return JSON.parse(json);
  } catch {
    return json;
  }
}
