import OpenAI from "openai";
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";
import { StreamAccumulator } from "./stream.ts";
import type { AssistantMessage, ChatModel, Message, ModelDelta, ToolSpec } from "./types.ts";

export interface OpenAICompatibleOptions {
  model: string;
  /** Any OpenAI-compatible endpoint: Ollama, llama.cpp, vLLM, OpenRouter... */
  baseURL: string;
  /** Ollama ignores the key, but the SDK requires a non-empty string. */
  apiKey?: string;
  temperature?: number;
}

/** Adapter from our neutral types to the OpenAI Chat Completions API. */
export class OpenAICompatibleModel implements ChatModel {
  readonly name: string;
  private readonly client: OpenAI;
  private readonly temperature: number;

  constructor(opts: OpenAICompatibleOptions) {
    this.name = opts.model;
    this.temperature = opts.temperature ?? 0;
    this.client = new OpenAI({ baseURL: opts.baseURL, apiKey: opts.apiKey ?? "not-needed" });
  }

  /** Always streams: it costs nothing extra, and one code path is simpler to test than two. */
  async complete(
    messages: readonly Message[],
    tools: readonly ToolSpec[],
    onDelta?: (delta: ModelDelta) => void,
  ): Promise<AssistantMessage> {
    const stream = await this.client.chat.completions.create({
      model: this.name,
      temperature: this.temperature,
      stream: true,
      messages: messages.map(toOpenAIMessage),
      ...(tools.length > 0 ? { tools: tools.map(toOpenAITool) } : {}),
    });

    const acc = new StreamAccumulator();
    for await (const chunk of stream) {
      for (const delta of acc.push(chunk)) onDelta?.(delta);
    }
    return acc.finish();
  }
}

export function toOpenAIMessage(message: Message): ChatCompletionMessageParam {
  switch (message.role) {
    case "system":
    case "user":
      return { role: message.role, content: message.content };
    case "assistant":
      return {
        role: "assistant",
        content: message.content,
        ...(message.toolCalls.length > 0
          ? {
              tool_calls: message.toolCalls.map((call) => ({
                id: call.id,
                type: "function" as const,
                function: { name: call.name, arguments: call.arguments },
              })),
            }
          : {}),
      };
    case "tool":
      return { role: "tool", tool_call_id: message.toolCallId, content: message.content };
  }
}

export function toOpenAITool(tool: ToolSpec): ChatCompletionTool {
  return {
    type: "function",
    function: { name: tool.name, description: tool.description, parameters: tool.parameters },
  };
}
