import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { OrderStore } from '../src/agent/store.ts';
import { Assistant } from '../src/app/assistant.ts';
import { createAppServer } from '../src/app/server.ts';
import { call, FakeModel, say, type FakeTurn } from '../src/llm/fake.ts';
import type { ChatMessage } from '../src/llm/types.ts';
import { Bm25Index } from '../src/rag/bm25.ts';
import { loadDocs } from '../src/rag/docs.ts';

let server: Server | undefined;
afterEach(() => new Promise<void>((done) => (server ? server.close(() => done()) : done())));

/** Starts the app on a free port with a scripted model; records what the model saw. */
async function start(turns: FakeTurn[]) {
  const seen: ChatMessage[][] = [];
  const recorded = turns.map<FakeTurn>((t) => (messages, tools, opts) => {
    seen.push(messages.map((m) => ({ ...m })));
    return t(messages, tools, opts);
  });
  const store = new OrderStore();
  const assistant = new Assistant({ model: new FakeModel(recorded), store, index: new Bm25Index(loadDocs('docs')), customerId: 'C-1001' });
  server = createAppServer({ assistant, store, webDir: 'web', customerId: 'C-1001', info: { model: 'fake' } });
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
  const post = async (path: string, body?: unknown) => {
    const res = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as any };
  };
  const get = async (path: string) => {
    const res = await fetch(base + path);
    return { status: res.status, type: res.headers.get('content-type'), text: await res.text() };
  };
  return { post, get, seen, store };
}

describe('POST /chat (RAG)', () => {
  it('answers from retrieved documents and returns the sources', async () => {
    const app = await start([say('You have 30 days to return an item (Returns and refunds policy).')]);
    const { status, body } = await app.post('/chat', { message: 'How many days do I have to return an item?' });
    expect(status).toBe(200);
    expect(body.reply).toMatch(/30 days/);
    expect(body.sessionId).toMatch(/^[\w-]+$/);
    expect(body.sources[0]).toMatchObject({ docId: 'returns-v3', section: 'Return window' });
    const system = app.seen[0]![0]!;
    expect(system.role).toBe('system');
    expect(system.content).toContain('within 30 days of delivery');
  });

  it('keeps the conversation per session', async () => {
    const app = await start([say('Delivery takes 1–3 working days.'), say('Yes, to Estonia too.'), say('Which question?')]);
    const first = await app.post('/chat', { message: 'How long does delivery take?' });
    await app.post('/chat', { message: 'And to Estonia?', sessionId: first.body.sessionId });
    expect(app.seen[1]!.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user']);
    await app.post('/chat', { message: 'And to Estonia?' }); // no sessionId: a fresh conversation
    expect(app.seen[2]!.map((m) => m.role)).toEqual(['system', 'user']);
  });

  it('rejects a missing message and a broken body', async () => {
    const app = await start([]);
    expect((await app.post('/chat', {})).status).toBe(400);
    expect((await app.post('/chat', [1, 2])).status).toBe(400);
  });

  it('reports a failed model call as 502', async () => {
    const app = await start([]); // script exhausted → the fake model throws
    const { status, body } = await app.post('/chat', { message: 'hello' });
    expect(status).toBe(502);
    expect(body.error).toMatch(/Model call failed/);
  });
});

describe('POST /agent, GET /state, POST /reset', () => {
  it('runs tools, changes state, and reset restores the seed', async () => {
    const app = await start([
      call('lookup_order', { order_id: 'NC-10421' }),
      call('issue_refund', { order_id: 'NC-10421', amount_eur: 20, reason: 'cracked lid' }),
      say('Refunded €20.'),
    ]);
    const { status, body } = await app.post('/agent', { message: 'Refund €20 on NC-10421, the lid is cracked.' });
    expect(status).toBe(200);
    expect(body.reply).toBe('Refunded €20.');
    expect(body.toolCalls.map((c: any) => c.name)).toEqual(['lookup_order', 'issue_refund']);
    expect(body.toolCalls[1].result).toEqual({ ok: true, refunded_eur: 20, order_id: 'NC-10421' });
    expect(app.seen[0]![0]!.content).toMatch(/Act with tools/);

    const state = JSON.parse((await app.get('/state')).text);
    expect(state.customerId).toBe('C-1001');
    expect(state.refunds).toMatchObject([{ orderId: 'NC-10421', amountEur: 20 }]);

    expect((await app.post('/reset')).body).toEqual({ ok: true });
    expect(JSON.parse((await app.get('/state')).text).refunds).toEqual([]);
  });

  it('remembers tool results for follow-up questions in the same session', async () => {
    const app = await start([call('lookup_order', { order_id: 'NC-10423' }), say('It has shipped.'), say('About 1–3 days.')]);
    const first = await app.post('/agent', { message: 'Where is NC-10423?' });
    await app.post('/agent', { message: 'When will it arrive?', sessionId: first.body.sessionId });
    expect(app.seen[2]!.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'tool', 'assistant', 'user']);
  });

  it('forgets conversations on reset', async () => {
    const app = await start([say('Hi.'), say('Hi again.')]);
    const first = await app.post('/agent', { message: 'Hello' });
    await app.post('/reset');
    await app.post('/agent', { message: 'Hello', sessionId: first.body.sessionId });
    expect(app.seen[1]!.map((m) => m.role)).toEqual(['system', 'user']);
  });
});

describe('web UI and misc routes', () => {
  it('serves the UI files and health, 404 for anything else', async () => {
    const app = await start([]);
    const page = await app.get('/');
    expect(page.status).toBe(200);
    expect(page.type).toMatch(/text\/html/);
    expect(page.text).toContain('NordCart Assist');
    expect((await app.get('/app.js')).type).toMatch(/javascript/);
    expect(JSON.parse((await app.get('/health')).text)).toMatchObject({ ok: true, model: 'fake' });
    expect((await app.get('/../package.json')).status).toBe(404);
    expect((await app.get('/nope')).status).toBe(404);
  });
});
