import OpenAI from "openai";
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";
import type { AssistantMessage, ChatModel, Message, ToolSpec } from "./types.ts";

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

  async complete(messages: readonly Message[], tools: readonly ToolSpec[]): Promise<AssistantMessage> {
    const response = await this.client.chat.completions.create({
      model: this.name,
      temperature: this.temperature,
      messages: messages.map(toOpenAIMessage),
      ...(tools.length > 0 ? { tools: tools.map(toOpenAITool) } : {}),
    });

    const choice = response.choices[0];
    if (!choice) throw new Error("Model returned no choices");

    const toolCalls = (choice.message.tool_calls ?? [])
      .filter((call) => call.type === "function")
      .map((call) => ({
        id: call.id,
        name: call.function.name,
        arguments: call.function.arguments,
      }));

    return { role: "assistant", content: choice.message.content ?? "", toolCalls };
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
