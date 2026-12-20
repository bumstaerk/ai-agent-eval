import { describe, expect, it } from "vitest";
import { type Action, initialState, reduce, type State } from "../../src/tui/state.ts";

const call = { id: "c1", name: "list_dir", arguments: "{}" };

function run(actions: Action[], state: State = initialState("hi")): State {
  return actions.reduce(reduce, state);
}

describe("TUI state", () => {
  it("starts with the user prompt", () => {
    expect(initialState("hi")).toMatchObject({ done: [{ kind: "user", text: "hi" }], status: "running" });
  });

  it("accumulates streaming text and reasoning separately", () => {
    const state = run([
      { type: "delta", delta: { kind: "reasoning", text: "Let me " } },
      { type: "delta", delta: { kind: "reasoning", text: "think." } },
      { type: "delta", delta: { kind: "text", text: "Hel" } },
      { type: "delta", delta: { kind: "text", text: "lo" } },
    ]);
    expect(state).toMatchObject({ streamingReasoning: "Let me think.", streamingText: "Hello" });
  });

  it("moves the final text to done and clears the live area", () => {
    const state = run([
      { type: "delta", delta: { kind: "text", text: "Hello" } },
      { type: "assistant", message: { role: "assistant", content: "Hello", toolCalls: [] } },
    ]);
    expect(state.done.at(-1)).toMatchObject({ kind: "text", text: "Hello" });
    expect(state).toMatchObject({ streamingText: "", streamingReasoning: "" });
  });

  it("keeps a tool call pending until its result arrives", () => {
    const afterCall = run([{ type: "assistant", message: { role: "assistant", content: "", toolCalls: [call] } }]);
    expect(afterCall.pendingCalls).toEqual([call]);
    expect(afterCall.done).toHaveLength(1); // only the prompt: no empty text item

    const afterResult = reduce(afterCall, { type: "tool_result", call, content: "a.txt", isError: false });
    expect(afterResult.pendingCalls).toEqual([]);
    expect(afterResult.done.at(-1)).toMatchObject({ kind: "tool", call, content: "a.txt", isError: false });
  });

  it("gives every finished item a unique id (React keys for <Static>)", () => {
    const state = run([
      { type: "assistant", message: { role: "assistant", content: "Looking.", toolCalls: [call] } },
      { type: "tool_result", call, content: "a.txt", isError: false },
      { type: "assistant", message: { role: "assistant", content: "Done.", toolCalls: [] } },
      { type: "finished" },
    ]);
    const ids = state.done.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(state.status).toBe("done");
  });

  it("tracks the permission prompt", () => {
    const request = { tool: "run_shell", summary: "ls" };
    const asking = reduce(initialState("hi"), { type: "confirm_request", request });
    expect(asking.confirm).toEqual(request);
    expect(reduce(asking, { type: "confirm_answered" }).confirm).toBeUndefined();
  });

  it("records a failure as an error item", () => {
    const state = reduce(initialState("hi"), { type: "failed", message: "Could not reach server" });
    expect(state).toMatchObject({ status: "failed" });
    expect(state.done.at(-1)).toMatchObject({ kind: "error", text: "Could not reach server" });
  });
});
