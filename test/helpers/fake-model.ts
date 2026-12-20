import type {
  AssistantMessage,
  ChatModel,
  Message,
  ModelDelta,
  ToolSpec,
} from "../../src/model/types.ts";

type Turn = AssistantMessage | ((messages: readonly Message[]) => AssistantMessage);

/** A model that replays a fixed script of replies and records what it was sent. */
export class ScriptedModel implements ChatModel {
  readonly name = "scripted";
  readonly calls: { messages: Message[]; tools: ToolSpec[] }[] = [];
  private readonly turns: Turn[];

  constructor(turns: Turn[]) {
    this.turns = [...turns];
  }

  async complete(
    messages: readonly Message[],
    tools: readonly ToolSpec[],
    onDelta?: (delta: ModelDelta) => void,
  ): Promise<AssistantMessage> {
    this.calls.push({ messages: [...messages], tools: [...tools] });
    const turn = this.turns.shift();
    if (!turn) throw new Error("ScriptedModel ran out of turns");
    const reply = typeof turn === "function" ? turn(messages) : turn;
    // Stream the text word by word, like a real model would.
    for (const word of reply.content.match(/\S+\s*/g) ?? []) onDelta?.({ kind: "text", text: word });
    return reply;
  }
}

export function say(content: string): AssistantMessage {
  return { role: "assistant", content, toolCalls: [] };
}

let nextId = 0;
export function callTool(name: string, args: unknown, rawArguments?: string): AssistantMessage {
  return {
    role: "assistant",
    content: "",
    toolCalls: [{ id: `call_${++nextId}`, name, arguments: rawArguments ?? JSON.stringify(args) }],
  };
}
