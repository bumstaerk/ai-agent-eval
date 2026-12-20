import { appendFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import type { AgentEvent, AgentResult } from "./agent.ts";

export interface SessionInfo {
  model: string;
  baseURL: string;
  cwd: string;
  prompt: string;
  /** Names of the skills available in this run. */
  skills: string[];
}

/** $XDG_STATE_HOME/ai-agent-eval/sessions, i.e. ~/.local/state/... by default. */
export function defaultSessionDir(env: NodeJS.ProcessEnv): string {
  const stateHome = env.XDG_STATE_HOME || path.join(homedir(), ".local", "state");
  return path.join(stateHome, "ai-agent-eval", "sessions");
}

/**
 * Writes a run to a JSONL file, one record per line, appended as events happen
 * so a crash still leaves a readable log.
 *
 * Streamed deltas are not logged one by one. Reasoning is collected and written
 * as a single record per step, because it is the best clue when a run goes wrong.
 */
export class SessionLog {
  readonly file: string;
  private reasoning = "";

  constructor(dir: string, info: SessionInfo, now = new Date()) {
    mkdirSync(dir, { recursive: true });
    const stamp = now.toISOString().replace(/[:.]/g, "-");
    const suffix = Math.random().toString(36).slice(2, 6);
    this.file = path.join(dir, `${stamp}-${suffix}.jsonl`);
    this.write({ type: "session_start", ...info });
  }

  readonly onEvent = (event: AgentEvent): void => {
    switch (event.type) {
      case "delta":
        if (event.delta.kind === "reasoning") this.reasoning += event.delta.text;
        return;
      case "assistant":
        if (this.reasoning) {
          this.write({ type: "reasoning", text: this.reasoning });
          this.reasoning = "";
        }
        this.write({ type: "assistant", content: event.message.content, toolCalls: event.message.toolCalls });
        return;
      case "tool_result":
        this.write({
          type: "tool_result",
          toolCallId: event.call.id,
          name: event.call.name,
          isError: event.isError,
          content: event.content,
        });
        return;
    }
  };

  end(result: Pick<AgentResult, "stopReason" | "steps" | "answer">): void {
    this.write({ type: "session_end", stopReason: result.stopReason, steps: result.steps, answer: result.answer });
  }

  fail(error: unknown): void {
    this.write({ type: "session_error", message: error instanceof Error ? error.message : String(error) });
  }

  private write(record: Record<string, unknown>): void {
    appendFileSync(this.file, `${JSON.stringify({ time: new Date().toISOString(), ...record })}\n`);
  }
}
