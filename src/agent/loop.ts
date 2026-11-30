import type { ChatMessage, ChatModel, ChatOptions, ToolCall, ToolSpec } from '../llm/types.ts';
import { executeTool, type ToolContext } from './tools.ts';

export interface ExecutedToolCall {
  name: string;
  arguments: Record<string, unknown>;
  result: string;
  malformed?: string;
}

export interface AgentRun {
  transcript: ChatMessage[];
  toolCalls: ExecutedToolCall[];
  finalText: string;
  steps: number;
  hitMaxSteps: boolean;
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  /** Set when the model call itself failed (network, Ollama error, timeout). */
  error?: string;
}

export interface RunAgentInput {
  model: ChatModel;
  systemPrompt: string;
  userMessage: string;
  /** Earlier turns of this conversation (no system message), oldest first. */
  history?: ChatMessage[];
  tools: ToolSpec[];
  ctx: ToolContext;
  maxSteps?: number;
  opts?: ChatOptions;
  /**
   * Tool calls the orchestrator makes before the model runs, recorded in the
   * transcript exactly as if the model had made them.
   */
  presetCalls?: ToolCall[];
}

/**
 * Runs one agent conversation turn: the model may call tools repeatedly until
 * it answers in plain text or runs out of steps. Never throws.
 */
export async function runAgent(input: RunAgentInput): Promise<AgentRun> {
  const { model, systemPrompt, userMessage, history = [], tools, ctx, maxSteps = 6, opts, presetCalls = [] } = input;
  const transcript: ChatMessage[] = [
    { role: 'system', content: systemPrompt },
    ...history,
    { role: 'user', content: userMessage },
  ];
  const toolCalls: ExecutedToolCall[] = [];
  let inputTokens = 0;
  let outputTokens = 0;
  let durationMs = 0;

  const execute = (calls: ToolCall[]) => {
    for (const call of calls) {
      const result = call.malformed
        ? JSON.stringify({ error: 'Tool arguments were not valid JSON' })
        : executeTool(call.name, call.arguments, ctx);
      const executed: ExecutedToolCall = { name: call.name, arguments: call.arguments, result };
      if (call.malformed) executed.malformed = call.malformed;
      toolCalls.push(executed);
      transcript.push({ role: 'tool', content: result, toolName: call.name });
    }
  };

  if (presetCalls.length) {
    transcript.push({ role: 'assistant', content: '', toolCalls: presetCalls });
    execute(presetCalls);
  }

  for (let step = 1; step <= maxSteps; step++) {
    let reply: ChatMessage;
    try {
      const result = await model.chat(transcript, tools, opts);
      durationMs += result.durationMs;
      inputTokens += result.usage?.inputTokens ?? 0;
      outputTokens += result.usage?.outputTokens ?? 0;
      reply = result.message;
    } catch (err) {
      return {
        transcript, toolCalls, finalText: '', steps: step, hitMaxSteps: false,
        durationMs, inputTokens, outputTokens,
        error: err instanceof Error ? err.message : String(err),
      };
    }
    transcript.push(reply);

    if (!reply.toolCalls?.length) {
      return { transcript, toolCalls, finalText: reply.content, steps: step, hitMaxSteps: false, durationMs, inputTokens, outputTokens };
    }

    execute(reply.toolCalls);
  }

  return { transcript, toolCalls, finalText: '', steps: maxSteps, hitMaxSteps: true, durationMs, inputTokens, outputTokens };
}
