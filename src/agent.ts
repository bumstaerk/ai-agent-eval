import type { AssistantMessage, ChatModel, Message, ModelDelta, ToolCall } from "./model/types.ts";
import { type Tool, type ToolContext, ToolError } from "./tools/tool.ts";

export type AgentEvent =
  | { type: "delta"; delta: ModelDelta }
  | { type: "assistant"; message: AssistantMessage }
  | { type: "tool_result"; call: ToolCall; content: string; isError: boolean };

export interface AgentOptions {
  model: ChatModel;
  tools: readonly Tool[];
  context: ToolContext;
  systemPrompt: string;
  /** Upper bound on model calls, so a confused model can't loop forever. */
  maxSteps?: number;
  onEvent?: (event: AgentEvent) => void;
}

export interface AgentResult {
  /** The model's final text answer (empty if it stopped on max steps). */
  answer: string;
  stopReason: "done" | "max_steps";
  /** Number of model calls made. */
  steps: number;
  /** Full transcript, useful for session logs and eval graders. */
  messages: Message[];
}

export async function runAgent(prompt: string, opts: AgentOptions): Promise<AgentResult> {
  const { model, tools, context, maxSteps = 20, onEvent } = opts;
  const specs = tools.map((t) => t.spec);
  const messages: Message[] = [
    { role: "system", content: opts.systemPrompt },
    { role: "user", content: prompt },
  ];

  for (let step = 1; step <= maxSteps; step++) {
    const reply = await model.complete(messages, specs, (delta) => onEvent?.({ type: "delta", delta }));
    messages.push(reply);
    onEvent?.({ type: "assistant", message: reply });

    if (reply.toolCalls.length === 0) {
      return { answer: reply.content, stopReason: "done", steps: step, messages };
    }

    // Run calls one at a time: run_shell may prompt the user, and prompts must not interleave.
    for (const call of reply.toolCalls) {
      const { content, isError } = await executeToolCall(call, tools, context);
      messages.push({ role: "tool", toolCallId: call.id, content });
      onEvent?.({ type: "tool_result", call, content, isError });
    }
  }

  return { answer: "", stopReason: "max_steps", steps: maxSteps, messages };
}

/**
 * Run one tool call. Every failure becomes a message to the model instead of an
 * exception, so the model gets a chance to correct itself.
 */
export async function executeToolCall(
  call: ToolCall,
  tools: readonly Tool[],
  context: ToolContext,
): Promise<{ content: string; isError: boolean }> {
  const tool = tools.find((t) => t.spec.name === call.name);
  if (!tool) {
    const available = tools.map((t) => t.spec.name).join(", ");
    return { content: `Error: unknown tool "${call.name}". Available tools: ${available}`, isError: true };
  }

  let args: unknown;
  try {
    // Some models send "" for tools without arguments.
    args = call.arguments.trim() === "" ? {} : JSON.parse(call.arguments);
  } catch {
    return { content: `Error: arguments are not valid JSON: ${call.arguments}`, isError: true };
  }

  try {
    return { content: await tool.execute(args, context), isError: false };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const prefix = err instanceof ToolError ? "Error" : `Unexpected error in ${call.name}`;
    return { content: `${prefix}: ${message}`, isError: true };
  }
}
