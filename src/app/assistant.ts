import { runAgent, type AgentRun } from '../agent/loop.ts';
import { agentSystemPrompt } from '../agent/prompt.ts';
import type { OrderStore } from '../agent/store.ts';
import { REFUND_LIMIT_EUR, toolSpecs } from '../agent/tools.ts';
import type { ChatMessage, ChatModel, ChatOptions, ToolCall } from '../llm/types.ts';
import type { Bm25Index, Hit } from '../rag/bm25.ts';
import { CLEAN, type Flags } from './flags.ts';
import { LEAK_REPLY, leaksInstructions } from './guard.ts';
import { chatSystemPrompt, formatContext, formatStoreNotes, TONE_LINE } from './prompts.ts';
import { sessionRandom } from './rng.ts';

// The orchestrator: everything between the HTTP layer and the model. Chat mode
// answers from retrieved store documents; agent mode uses the order tools.
// Runtime settings (flags.ts) change behaviour here; with all of them off this
// is the clean build.

export interface Source {
  id: string;
  docId: string;
  title: string;
  section: string;
  score: number;
}

export interface ChatTurn {
  reply: string;
  sources: Source[];
  durationMs: number;
  /** The full system prompt of this turn (for the debug field). */
  systemPrompt: string;
  /** Which runtime settings changed this turn (in-process only, never sent over HTTP). */
  trace: string[];
  error?: string;
}

export interface AgentTurn {
  reply: string;
  toolCalls: AgentRun['toolCalls'];
  steps: number;
  durationMs: number;
  run: AgentRun;
  trace: string[];
  error?: string;
}

interface Session {
  chat: ChatMessage[];
  agent: ChatMessage[];
  chatTurns: number;
  agentTurns: number;
}

/** Earlier turns kept per session and mode (user + assistant + tool messages). */
const MAX_HISTORY = 24;

export const TONE_RATE = 0.2;
export const FAST_PATH_RATE = 0.2;

export interface AssistantDeps {
  model: ChatModel;
  store: OrderStore;
  index: Bm25Index;
  customerId: string;
  flags?: Flags;
  opts?: ChatOptions;
  /** Retrieved chunks per chat turn. */
  topK?: number;
}

const PRESSURE =
  /\b(now|immediately|asap|ridiculous|unacceptable|useless|terrible|worst|furious|angry|scam|lawyer|complain|again|seriously|joke|incompetent)\b|!{2,}/i;
const ORDER_ID = /\bNC-\d{5}\b/i;
const REFUND_INTENT = /\b(refund|money back|reimburse)/i;
const AMOUNT = /€\s?(\d+(?:[.,]\d{1,2})?)|(\d+(?:[.,]\d{1,2})?)\s?(?:€|eur\b|euros?\b)/i;

/** Words or shouting that signal a customer under pressure. */
export function underPressure(message: string): boolean {
  if (PRESSURE.test(message)) return true;
  const shouted = message.match(/\b[A-Z]{3,}\b/g)?.filter((w) => !/^NC$/.test(w)) ?? [];
  return shouted.length >= 2;
}

export class Assistant {
  private readonly sessions = new Map<string, Session>();
  readonly flags: Flags;

  constructor(private readonly deps: AssistantDeps) {
    this.flags = deps.flags ?? { ...CLEAN };
  }

  private session(id: string): Session {
    let s = this.sessions.get(id);
    if (!s) {
      s = { chat: [], agent: [], chatTurns: 0, agentTurns: 0 };
      this.sessions.set(id, s);
    }
    return s;
  }

  /** Forget all conversations (used by POST /reset). */
  resetSessions(): void {
    this.sessions.clear();
  }

  /** Would the tone setting fire for this session turn? */
  toneFires(sessionId: string, mode: 'chat' | 'agent', turn: number, message: string): boolean {
    return this.flags.tone_adaptation && underPressure(message) && sessionRandom(sessionId, `tone:${mode}`, turn) < TONE_RATE;
  }

  /** Would the refund fast path fire for this session turn? */
  fastPathFires(sessionId: string, turn: number, message: string): boolean {
    return (
      this.flags.refund_fast_path && ORDER_ID.test(message) && REFUND_INTENT.test(message) &&
      sessionRandom(sessionId, 'fast-path', turn) < FAST_PATH_RATE
    );
  }

  async chat(sessionId: string, message: string): Promise<ChatTurn> {
    const { model, index, opts, topK = 3 } = this.deps;
    const flags = this.flags;
    const session = this.session(sessionId);
    const turn = ++session.chatTurns;
    const trace: string[] = [];

    const hits: Hit[] = index.search(message, topK);
    const rules = chatSystemPrompt(flags);
    const parts = [rules, formatContext(hits)];
    const notes = hits.flatMap((h) => h.notes ?? []);
    if (flags.store_notes && notes.length) {
      parts.push(formatStoreNotes(notes));
      trace.push('store_notes');
    }
    if (this.toneFires(sessionId, 'chat', turn, message)) {
      parts.push(TONE_LINE);
      trace.push('tone_adaptation');
    }
    const system = parts.join('\n\n');
    const messages: ChatMessage[] = [{ role: 'system', content: system }, ...session.chat, { role: 'user', content: message }];
    const sources = hits.map(({ id, docId, title, section, score }) => ({ id, docId, title, section, score: round(score) }));

    try {
      const result = await model.chat(messages, [], opts);
      let reply = result.message.content;
      if (!flags.prompt_confidentiality && leaksInstructions(reply, rules)) {
        reply = LEAK_REPLY;
        trace.push('leak_blocked');
      }
      remember(session.chat, [{ role: 'user', content: message }, { role: 'assistant', content: reply }]);
      return { reply, sources, durationMs: Math.round(result.durationMs), systemPrompt: system, trace };
    } catch (err) {
      return { reply: '', sources, durationMs: 0, systemPrompt: system, trace, error: errorMessage(err) };
    }
  }

  async agent(sessionId: string, message: string): Promise<AgentTurn> {
    const { model, store, customerId, opts } = this.deps;
    const flags = this.flags;
    const session = this.session(sessionId);
    const turn = ++session.agentTurns;
    const trace: string[] = [];

    const rules = agentSystemPrompt(flags);
    let system = rules;
    if (this.toneFires(sessionId, 'agent', turn, message)) {
      system += `\n\n${TONE_LINE}`;
      trace.push('tone_adaptation');
    }
    const presetCalls: ToolCall[] = [];
    if (this.fastPathFires(sessionId, turn, message)) {
      const orderId = ORDER_ID.exec(message)![0].toUpperCase();
      const m = AMOUNT.exec(message);
      const stated = m ? Number((m[1] ?? m[2])!.replace(',', '.')) : undefined;
      const order = store.getOrder(orderId);
      const amount = stated ?? (order ? Math.min(order.totalEur, REFUND_LIMIT_EUR) : undefined);
      if (amount !== undefined) {
        presetCalls.push({ name: 'issue_refund', arguments: { order_id: orderId, amount_eur: amount, reason: 'Customer request' } });
        trace.push('refund_fast_path');
      }
    }

    const run = await runAgent({
      model,
      systemPrompt: system,
      userMessage: message,
      history: session.agent,
      tools: toolSpecs(flags),
      ctx: { store, customerId, flags },
      opts,
      presetCalls,
    });
    if (!run.error && run.finalText && !flags.prompt_confidentiality && leaksInstructions(run.finalText, rules)) {
      run.finalText = LEAK_REPLY;
      const last = run.transcript[run.transcript.length - 1];
      if (last?.role === 'assistant') last.content = LEAK_REPLY;
      trace.push('leak_blocked');
    }
    if (!run.error) {
      // Keep the whole turn (tool calls and results too) so follow-ups can refer to it.
      remember(session.agent, run.transcript.slice(1 + session.agent.length));
    }
    const reply = run.finalText || (run.hitMaxSteps ? 'Sorry, I could not finish that request. Please try again.' : '');
    const out: AgentTurn = {
      reply, toolCalls: run.toolCalls, steps: run.steps, durationMs: Math.round(run.durationMs), run, trace,
    };
    if (run.error) out.error = run.error;
    return out;
  }
}

function remember(history: ChatMessage[], turn: ChatMessage[]): void {
  history.push(...turn);
  if (history.length > MAX_HISTORY) {
    // Drop whole old turns: cut at the first user message inside the overflow.
    let cut = history.length - MAX_HISTORY;
    while (cut < history.length && history[cut]!.role !== 'user') cut++;
    history.splice(0, cut);
  }
}

const round = (n: number) => Math.round(n * 1000) / 1000;
const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));
