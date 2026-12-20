import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { type AgentEvent, type AgentOptions, runAgent } from "../src/agent.ts";
import type { ChatModel } from "../src/model/types.ts";
import { listDirTool } from "../src/tools/list-dir.ts";
import { readFileTool } from "../src/tools/read-file.ts";
import { runShellTool } from "../src/tools/run-shell.ts";
import { callTool, say, ScriptedModel } from "./helpers/fake-model.ts";
import { makeContext, makeWorkspace } from "./helpers/workspace.ts";

const tools = [readFileTool, listDirTool, runShellTool];

async function setup(model: ChatModel, overrides: Partial<AgentOptions> = {}) {
  const cwd = await makeWorkspace({ "README.md": "# Demo\nA tiny demo project." });
  const events: AgentEvent[] = [];
  const options: AgentOptions = {
    model,
    tools,
    context: makeContext(cwd),
    systemPrompt: "test prompt",
    onEvent: (e) => events.push(e),
    ...overrides,
  };
  return { cwd, options, events };
}

/** The content of the last tool message the model was shown. */
function lastToolResult(model: ScriptedModel): string {
  const messages = model.calls.at(-1)?.messages ?? [];
  const last = messages.at(-1);
  if (last?.role !== "tool") throw new Error("expected the last message to be a tool result");
  return last.content;
}

describe("runAgent", () => {
  it("returns a direct answer without tool calls", async () => {
    const model = new ScriptedModel([say("Hello!")]);
    const { options } = await setup(model);
    const result = await runAgent("hi", options);
    expect(result).toMatchObject({ answer: "Hello!", stopReason: "done", steps: 1 });
  });

  it("sends the system prompt, user prompt and tool specs", async () => {
    const model = new ScriptedModel([say("ok")]);
    const { options } = await setup(model);
    await runAgent("what is this?", options);
    const first = model.calls[0];
    expect(first?.messages).toEqual([
      { role: "system", content: "test prompt" },
      { role: "user", content: "what is this?" },
    ]);
    expect(first?.tools.map((t) => t.name)).toEqual(["read_file", "list_dir", "run_shell"]);
  });

  it("runs a tool and feeds the result back to the model", async () => {
    const model = new ScriptedModel([
      callTool("read_file", { path: "README.md" }),
      say("It is a tiny demo project."),
    ]);
    const { options, events } = await setup(model);
    const result = await runAgent("what does this repo do?", options);

    expect(result).toMatchObject({ answer: "It is a tiny demo project.", steps: 2 });
    expect(lastToolResult(model)).toBe("# Demo\nA tiny demo project.");
    const steps = events.filter((e) => e.type !== "delta").map((e) => e.type);
    expect(steps).toEqual(["assistant", "tool_result", "assistant"]);
  });

  it("forwards streamed text as delta events before the full message", async () => {
    const model = new ScriptedModel([say("Hello there")]);
    const { options, events } = await setup(model);
    await runAgent("hi", options);
    expect(events).toEqual([
      { type: "delta", delta: { kind: "text", text: "Hello " } },
      { type: "delta", delta: { kind: "text", text: "there" } },
      { type: "assistant", message: say("Hello there") },
    ]);
  });

  it("links each tool result to its call id", async () => {
    const turn = callTool("list_dir", {});
    const model = new ScriptedModel([turn, say("done")]);
    const { options } = await setup(model);
    const result = await runAgent("ls", options);
    const toolMessage = result.messages.find((m) => m.role === "tool");
    expect(toolMessage).toMatchObject({ toolCallId: turn.toolCalls[0]?.id });
  });

  it("reports an unknown tool to the model instead of crashing", async () => {
    const model = new ScriptedModel([callTool("write_file", { path: "x" }), say("sorry")]);
    const { options, events } = await setup(model);
    await runAgent("go", options);
    expect(lastToolResult(model)).toMatch(/unknown tool "write_file".*read_file, list_dir, run_shell/);
    expect(events.find((e) => e.type === "tool_result")).toMatchObject({ isError: true });
  });

  it("reports malformed JSON arguments to the model", async () => {
    const model = new ScriptedModel([callTool("read_file", null, '{"path": "README.md"'), say("oops")]);
    const { options } = await setup(model);
    await runAgent("go", options);
    expect(lastToolResult(model)).toMatch(/not valid JSON/);
  });

  it("reports invalid arguments so the model can retry", async () => {
    const model = new ScriptedModel([
      callTool("read_file", { file: "README.md" }),
      callTool("read_file", { path: "README.md" }),
      say("A demo."),
    ]);
    const { options, events } = await setup(model);
    const result = await runAgent("go", options);
    expect(result.answer).toBe("A demo.");
    const toolResults = events.filter((e) => e.type === "tool_result");
    expect(toolResults.map((e) => e.isError)).toEqual([true, false]);
  });

  it("treats empty arguments as an empty object", async () => {
    const model = new ScriptedModel([callTool("list_dir", null, ""), say("ok")]);
    const { options } = await setup(model);
    await runAgent("go", options);
    expect(lastToolResult(model)).toBe("README.md");
  });

  it("runs every tool call in a turn, in order", async () => {
    const model = new ScriptedModel([
      {
        role: "assistant",
        content: "",
        toolCalls: [
          { id: "a", name: "list_dir", arguments: "{}" },
          { id: "b", name: "read_file", arguments: '{"path":"README.md"}' },
        ],
      },
      say("done"),
    ]);
    const { options } = await setup(model);
    const result = await runAgent("go", options);
    const toolIds = result.messages.flatMap((m) => (m.role === "tool" ? [m.toolCallId] : []));
    expect(toolIds).toEqual(["a", "b"]);
  });

  it("does not run a denied shell command and tells the model", async () => {
    const model = new ScriptedModel([
      callTool("run_shell", { command: "touch should-not-exist.txt" }),
      say("ok"),
    ]);
    const { cwd, options } = await setup(model);
    options.context = { ...options.context, confirm: async () => false };
    await runAgent("go", options);
    expect(lastToolResult(model)).toMatch(/denied/);
    expect(existsSync(path.join(cwd, "should-not-exist.txt"))).toBe(false);
  });

  it("stops after maxSteps", async () => {
    const looping = () => callTool("list_dir", {});
    const model = new ScriptedModel([looping, looping, looping, looping]);
    const { options } = await setup(model, { maxSteps: 3 });
    const result = await runAgent("go", options);
    expect(result).toMatchObject({ stopReason: "max_steps", steps: 3, answer: "" });
    expect(model.calls).toHaveLength(3);
  });

  it("propagates model errors (e.g. server unreachable)", async () => {
    const model = new ScriptedModel([]);
    const { options } = await setup(model);
    await expect(runAgent("go", options)).rejects.toThrow(/ran out of turns/);
  });
});
