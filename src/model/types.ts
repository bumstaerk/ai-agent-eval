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

/**
 * A piece of a reply as it streams in. "reasoning" is the model's thinking
 * (gpt-oss and other reasoning models); it is shown live but not kept in the transcript.
 */
export interface ModelDelta {
  kind: "text" | "reasoning";
  text: string;
}

export interface ChatModel {
  /** Human-readable identifier, e.g. "gpt-oss:20b". */
  readonly name: string;
  /**
   * Get the next assistant message. If `onDelta` is given, text and reasoning are
   * reported as they arrive; the returned message is always complete.
   */
  complete(
    messages: readonly Message[],
    tools: readonly ToolSpec[],
    onDelta?: (delta: ModelDelta) => void,
  ): Promise<AssistantMessage>;
}
