/**
 * Provider-neutral message and model types.
 *
 * The agent loop only depends on these, never on the `openai` SDK directly.
 * That keeps the loop testable with a scripted fake model and makes it easy
 * to add other backends later.
 */

export interface ToolCall {
  id: string;
  name: string;
  /** Raw JSON string exactly as the model produced it. It may be malformed. */
  arguments: string;
}

export type Message =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls: ToolCall[] }
  | { role: "tool"; toolCallId: string; content: string };

export type AssistantMessage = Extract<Message, { role: "assistant" }>;

/** What the model sees about a tool: name, description and a JSON Schema. */
export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ChatModel {
  /** Human-readable identifier, e.g. "gpt-oss:20b". */
  readonly name: string;
  complete(messages: readonly Message[], tools: readonly ToolSpec[]): Promise<AssistantMessage>;
}
