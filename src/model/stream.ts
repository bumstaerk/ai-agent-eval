import type { ChatCompletionChunk } from "openai/resources/chat/completions";
import type { AssistantMessage, ModelDelta } from "./types.ts";

/**
 * Reasoning text is not part of the OpenAI spec: Ollama sends `reasoning`,
 * vLLM and DeepSeek send `reasoning_content`.
 */
type DeltaWithReasoning = ChatCompletionChunk.Choice.Delta & {
  reasoning?: string | null;
  reasoning_content?: string | null;
};

interface PartialToolCall {
  id: string;
  name: string;
  arguments: string;
}

/**
 * Builds a complete assistant message from streamed chunks.
 *
 * Tool calls arrive keyed by `index`. Some servers (Ollama) send each call in one
 * chunk; others (OpenRouter, vLLM) send the id and name first and then the
 * arguments in many small pieces, so everything is appended per index.
 */
export class StreamAccumulator {
  private content = "";
  private readonly toolCalls = new Map<number, PartialToolCall>();

  /** Add a chunk; returns the text and reasoning deltas it contained. */
  push(chunk: ChatCompletionChunk): ModelDelta[] {
    const delta = chunk.choices[0]?.delta as DeltaWithReasoning | undefined;
    if (!delta) return [];
    const out: ModelDelta[] = [];

    const reasoning = delta.reasoning ?? delta.reasoning_content;
    if (reasoning) out.push({ kind: "reasoning", text: reasoning });

    if (delta.content) {
      this.content += delta.content;
      out.push({ kind: "text", text: delta.content });
    }

    for (const part of delta.tool_calls ?? []) {
      const call = this.toolCalls.get(part.index) ?? { id: "", name: "", arguments: "" };
      if (part.id) call.id = part.id;
      if (part.function?.name) call.name += part.function.name;
      if (part.function?.arguments) call.arguments += part.function.arguments;
      this.toolCalls.set(part.index, call);
    }
    return out;
  }

  finish(): AssistantMessage {
    const toolCalls = [...this.toolCalls.entries()]
      .sort(([a], [b]) => a - b)
      // Some servers omit ids; the loop needs one to pair each result with its call.
      .map(([index, call]) => ({ ...call, id: call.id || `call_${index}` }));
    return { role: "assistant", content: this.content, toolCalls };
  }
}
