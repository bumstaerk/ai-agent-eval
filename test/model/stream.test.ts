import type { ChatCompletionChunk } from "openai/resources/chat/completions";
import { describe, expect, it } from "vitest";
import { StreamAccumulator } from "../../src/model/stream.ts";

/** Build a chunk with just the fields the accumulator reads. */
function chunk(delta: Record<string, unknown>): ChatCompletionChunk {
  return {
    id: "c",
    object: "chat.completion.chunk",
    created: 0,
    model: "m",
    choices: [{ index: 0, delta, finish_reason: null }],
  } as ChatCompletionChunk;
}

describe("StreamAccumulator", () => {
  it("collects text and reports it as deltas", () => {
    const acc = new StreamAccumulator();
    expect(acc.push(chunk({ role: "assistant", content: "Hel" }))).toEqual([{ kind: "text", text: "Hel" }]);
    acc.push(chunk({ content: "lo" }));
    expect(acc.finish()).toEqual({ role: "assistant", content: "Hello", toolCalls: [] });
  });

  it("reports reasoning from Ollama (reasoning) and vLLM (reasoning_content) without keeping it", () => {
    const acc = new StreamAccumulator();
    expect(acc.push(chunk({ content: "", reasoning: "We need" }))).toEqual([
      { kind: "reasoning", text: "We need" },
    ]);
    expect(acc.push(chunk({ reasoning_content: " to think" }))).toEqual([
      { kind: "reasoning", text: " to think" },
    ]);
    expect(acc.finish().content).toBe("");
  });

  it("handles a tool call sent in one chunk (Ollama)", () => {
    const acc = new StreamAccumulator();
    acc.push(
      chunk({
        tool_calls: [
          { index: 0, id: "call_1", type: "function", function: { name: "list_dir", arguments: '{"path":"."}' } },
        ],
      }),
    );
    expect(acc.finish().toolCalls).toEqual([{ id: "call_1", name: "list_dir", arguments: '{"path":"."}' }]);
  });

  it("joins tool call arguments split across chunks, for several calls (OpenRouter, vLLM)", () => {
    const acc = new StreamAccumulator();
    acc.push(chunk({ tool_calls: [{ index: 0, id: "a", type: "function", function: { name: "read_file", arguments: "" } }] }));
    acc.push(chunk({ tool_calls: [{ index: 0, function: { arguments: '{"pa' } }] }));
    acc.push(chunk({ tool_calls: [{ index: 1, id: "b", type: "function", function: { name: "list_dir", arguments: "{}" } }] }));
    acc.push(chunk({ tool_calls: [{ index: 0, function: { arguments: 'th":"a.ts"}' } }] }));
    expect(acc.finish().toolCalls).toEqual([
      { id: "a", name: "read_file", arguments: '{"path":"a.ts"}' },
      { id: "b", name: "list_dir", arguments: "{}" },
    ]);
  });

  it("makes up an id when the server sends none", () => {
    const acc = new StreamAccumulator();
    acc.push(chunk({ tool_calls: [{ index: 0, function: { name: "list_dir", arguments: "{}" } }] }));
    expect(acc.finish().toolCalls[0]?.id).toBe("call_0");
  });

  it("ignores chunks without choices (e.g. a final usage chunk)", () => {
    const acc = new StreamAccumulator();
    expect(acc.push({ ...chunk({}), choices: [] })).toEqual([]);
  });
});
