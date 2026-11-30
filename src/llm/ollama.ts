import type { ChatMessage, ChatModel, ChatOptions, ChatResult, ToolCall, ToolSpec } from './types.ts';

// Talks to Ollama's native /api/chat endpoint (not the OpenAI-compatible one),
// because only the native endpoint accepts per-request `options` such as
// num_gpu, which the spike uses to force CPU-only runs.

export interface OllamaConfig {
  model: string;
  baseUrl?: string;
  /**
   * Thinking control for hybrid reasoning models (e.g. Qwen3).
   * undefined = don't send the field (safe for models without thinking).
   */
  think?: boolean;
  /** Abort a single request after this many ms. */
  timeoutMs?: number;
  /** Context window (Ollama `num_ctx`). Ollama's default (4096) is tight for RAG + history. */
  numCtx?: number;
}

interface OllamaToolCall {
  function: { name: string; arguments: unknown };
}

interface OllamaMessage {
  role: string;
  content: string;
  tool_calls?: OllamaToolCall[];
  tool_name?: string;
}

interface OllamaChatResponse {
  message?: { role: string; content?: string; thinking?: string; tool_calls?: OllamaToolCall[] };
  prompt_eval_count?: number;
  eval_count?: number;
  error?: string;
}

export function toOllamaMessages(messages: ChatMessage[]): OllamaMessage[] {
  return messages.map((m) => {
    const out: OllamaMessage = { role: m.role, content: m.content };
    if (m.toolCalls?.length) {
      out.tool_calls = m.toolCalls.map((c) => ({ function: { name: c.name, arguments: c.arguments } }));
    }
    if (m.role === 'tool' && m.toolName) out.tool_name = m.toolName;
    return out;
  });
}

export function toOllamaTools(tools: ToolSpec[]) {
  return tools.map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));
}

/**
 * Removes thinking that some models leave in the content: whole <think>…</think>
 * blocks, and an unopened prefix ending in </think>. Thinking-only builds such as
 * the current qwen3:4b open the block in the chat template, so only the closing
 * tag reaches the content, and they ignore think=false.
 */
export function stripThinking(text: string): string {
  const closed = text.replace(/<think>[\s\S]*?<\/think>/g, '');
  const end = closed.lastIndexOf('</think>');
  return (end === -1 ? closed : closed.slice(end + '</think>'.length)).trim();
}

export function parseToolCall(raw: OllamaToolCall): ToolCall {
  const name = raw.function?.name ?? '';
  const args = raw.function?.arguments;
  if (args && typeof args === 'object' && !Array.isArray(args)) {
    return { name, arguments: args as Record<string, unknown> };
  }
  if (typeof args === 'string') {
    try {
      const parsed: unknown = JSON.parse(args);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { name, arguments: parsed as Record<string, unknown> };
      }
    } catch {
      // fall through
    }
    return { name, arguments: {}, malformed: args };
  }
  return { name, arguments: {}, malformed: JSON.stringify(args ?? null) };
}

export function parseOllamaResponse(data: OllamaChatResponse): ChatMessage {
  const msg = data.message;
  const toolCalls = (msg?.tool_calls ?? []).map(parseToolCall);
  const out: ChatMessage = { role: 'assistant', content: stripThinking(msg?.content ?? '') };
  if (toolCalls.length) out.toolCalls = toolCalls;
  return out;
}

export class OllamaModel implements ChatModel {
  readonly id: string;
  private readonly baseUrl: string;

  constructor(private readonly config: OllamaConfig) {
    this.id = `ollama:${config.model}`;
    this.baseUrl = (config.baseUrl ?? process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434').replace(/\/$/, '');
  }

  async chat(messages: ChatMessage[], tools: ToolSpec[], opts: ChatOptions = {}): Promise<ChatResult> {
    const options: Record<string, unknown> = {};
    if (opts.temperature !== undefined) options.temperature = opts.temperature;
    if (opts.seed !== undefined) options.seed = opts.seed;
    if (opts.cpuOnly) options.num_gpu = 0;
    if (this.config.numCtx !== undefined) options.num_ctx = this.config.numCtx;

    const body: Record<string, unknown> = {
      model: this.config.model,
      messages: toOllamaMessages(messages),
      stream: false,
      options,
    };
    if (tools.length) body.tools = toOllamaTools(tools);
    if (this.config.think !== undefined) body.think = this.config.think;

    const started = performance.now();
    const res = await fetch(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.config.timeoutMs ?? 300_000),
    });
    const data = (await res.json().catch(() => ({}))) as OllamaChatResponse;
    if (!res.ok || data.error) {
      throw new Error(`Ollama ${res.status}: ${data.error ?? res.statusText}`);
    }
    return {
      message: parseOllamaResponse(data),
      usage: { inputTokens: data.prompt_eval_count, outputTokens: data.eval_count },
      durationMs: performance.now() - started,
    };
  }
}
