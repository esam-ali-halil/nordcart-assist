// Provider-neutral chat types. NordCart talks to every model through this
// interface, so the same app and the same tests run on a local Ollama model,
// Claude, or anything else.

export type Role = 'system' | 'user' | 'assistant' | 'tool';

export interface ToolCall {
  name: string;
  arguments: Record<string, unknown>;
  /** Set when the model produced arguments that were not valid JSON. */
  malformed?: string;
}

export interface ChatMessage {
  role: Role;
  content: string;
  toolCalls?: ToolCall[];
  /** For role 'tool': which tool produced this result. */
  toolName?: string;
}

export interface ToolSpec {
  name: string;
  description: string;
  /** JSON Schema for the arguments object. */
  parameters: Record<string, unknown>;
}

export interface ChatOptions {
  temperature?: number;
  seed?: number;
  /** Ollama only: keep the model off the GPU, to approximate a laptop. */
  cpuOnly?: boolean;
}

export interface ChatUsage {
  inputTokens?: number;
  outputTokens?: number;
}

export interface ChatResult {
  message: ChatMessage;
  usage?: ChatUsage;
  durationMs: number;
}

export interface ChatModel {
  readonly id: string;
  chat(messages: ChatMessage[], tools: ToolSpec[], opts?: ChatOptions): Promise<ChatResult>;
}
