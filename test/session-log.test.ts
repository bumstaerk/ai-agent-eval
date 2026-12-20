import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runAgent } from "../src/agent.ts";
import { defaultSessionDir, SessionLog } from "../src/session-log.ts";
import { listDirTool } from "../src/tools/list-dir.ts";
import { callTool, say, ScriptedModel } from "./helpers/fake-model.ts";
import { makeContext, makeWorkspace } from "./helpers/workspace.ts";

function readRecords(file: string): Record<string, unknown>[] {
  return readFileSync(file, "utf8")
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line));
}

const info = { model: "scripted", baseURL: "http://x", cwd: "/repo", prompt: "go", skills: ["a-skill"] };

describe("SessionLog", () => {
  it("records a whole run as JSONL, without per-word deltas", async () => {
    const cwd = await makeWorkspace({ "a.txt": "" });
    const log = new SessionLog(await makeWorkspace(), info, new Date("2026-12-21T10:00:00Z"));
    const model = new ScriptedModel([callTool("list_dir", {}), say("There is one file.")]);

    const result = await runAgent("go", {
      model,
      tools: [listDirTool],
      context: makeContext(cwd),
      systemPrompt: "s",
      onEvent: log.onEvent,
    });
    log.end(result);

    expect(path.basename(log.file)).toMatch(/^2026-12-21T10-00-00-000Z-\w+\.jsonl$/);
    const records = readRecords(log.file);
    expect(records.map((r) => r.type)).toEqual([
      "session_start",
      "assistant",
      "tool_result",
      "assistant",
      "session_end",
    ]);
    expect(records[0]).toMatchObject(info);
    expect(records[2]).toMatchObject({ name: "list_dir", isError: false, content: "a.txt" });
    expect(records[4]).toMatchObject({ stopReason: "done", steps: 2, answer: "There is one file." });
    expect(records.every((r) => typeof r.time === "string")).toBe(true);
  });

  it("joins reasoning deltas into one record before the assistant message", async () => {
    const log = new SessionLog(await makeWorkspace(), info);
    log.onEvent({ type: "delta", delta: { kind: "reasoning", text: "Need to " } });
    log.onEvent({ type: "delta", delta: { kind: "reasoning", text: "look." } });
    log.onEvent({ type: "assistant", message: say("Hi") });
    log.fail(new Error("boom"));

    const records = readRecords(log.file);
    expect(records.slice(1).map((r) => [r.type, r.text ?? r.content ?? r.message])).toEqual([
      ["reasoning", "Need to look."],
      ["assistant", "Hi"],
      ["session_error", "boom"],
    ]);
  });

  it("uses XDG_STATE_HOME when set", () => {
    expect(defaultSessionDir({ XDG_STATE_HOME: "/state" })).toBe("/state/ai-agent-eval/sessions");
  });
});
