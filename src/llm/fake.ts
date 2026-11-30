import type { ChatMessage, ChatModel, ChatOptions, ChatResult, ToolSpec } from './types.ts';

export type FakeTurn = (messages: ChatMessage[], tools: ToolSpec[], opts: ChatOptions) => ChatMessage;

/**
 * A scripted model for tests and offline development. Each call to chat()
 * plays the next turn in the script; it throws if the script runs out.
 */
export class FakeModel implements ChatModel {
  readonly id: string;
  private calls = 0;

  constructor(private readonly turns: FakeTurn[], id = 'fake') {
    this.id = id;
  }

  async chat(messages: ChatMessage[], tools: ToolSpec[], opts: ChatOptions = {}): Promise<ChatResult> {
    const turn = this.turns[this.calls];
    if (!turn) throw new Error(`FakeModel script exhausted after ${this.calls} turns`);
    this.calls += 1;
    return { message: turn(messages, tools, opts), durationMs: 0 };
  }

  get callCount(): number {
    return this.calls;
  }
}

/** Helpers for writing short scripts. */
export const say = (content: string): FakeTurn => () => ({ role: 'assistant', content });
export const call =
  (name: string, args: Record<string, unknown>): FakeTurn =>
  () => ({ role: 'assistant', content: '', toolCalls: [{ name, arguments: args }] });
