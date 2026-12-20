import { describe, expect, it } from "vitest";
import { toOpenAIMessage } from "../../src/model/openai.ts";

describe("toOpenAIMessage", () => {
  it("omits tool_calls on a plain assistant message", () => {
    expect(toOpenAIMessage({ role: "assistant", content: "hi", toolCalls: [] })).toEqual({
      role: "assistant",
      content: "hi",
    });
  });

  it("maps tool calls and tool results to the wire format", () => {
    const call = { id: "c1", name: "read_file", arguments: '{"path":"a"}' };
    expect(toOpenAIMessage({ role: "assistant", content: "", toolCalls: [call] })).toEqual({
      role: "assistant",
      content: "",
      tool_calls: [
        { id: "c1", type: "function", function: { name: "read_file", arguments: '{"path":"a"}' } },
      ],
    });
    expect(toOpenAIMessage({ role: "tool", toolCallId: "c1", content: "ok" })).toEqual({
      role: "tool",
      tool_call_id: "c1",
      content: "ok",
    });
  });
});
