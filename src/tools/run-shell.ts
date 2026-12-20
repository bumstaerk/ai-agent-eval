import { spawn } from "node:child_process";
import { z } from "zod";
import { defineTool, truncate } from "./tool.ts";

const MAX_CHARS = 20_000;
const DEFAULT_TIMEOUT_MS = 30_000;

export interface ShellResult {
  exitCode: number | null;
  output: string;
  timedOut: boolean;
}

/**
 * Run a command with bash in `cwd`, merging stdout and stderr.
 * stdin is closed so interactive commands fail fast instead of hanging,
 * and on timeout the whole process group is killed, not just bash.
 */
export function runCommand(command: string, cwd: string, timeoutMs: number): Promise<ShellResult> {
  return new Promise((resolve, reject) => {
    const child = spawn("bash", ["-c", command], {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
      detached: true,
    });
    let output = "";
    let timedOut = false;
    child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()));

    const timer = setTimeout(() => {
      timedOut = true;
      if (child.pid !== undefined) process.kill(-child.pid, "SIGKILL");
    }, timeoutMs);

    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (exitCode) => {
      clearTimeout(timer);
      resolve({ exitCode, output, timedOut });
    });
  });
}

export function makeRunShellTool(timeoutMs = DEFAULT_TIMEOUT_MS) {
  return defineTool({
    name: "run_shell",
    description:
      "Run a bash command in the workspace root and return its exit code and combined output. " +
      "The user must approve each command. Commands cannot read stdin.",
    schema: z.object({
      command: z.string().min(1).describe("The bash command to run, e.g. 'git log --oneline -5'"),
    }),
    async run({ command }, ctx) {
      const approved = await ctx.confirm({ tool: "run_shell", summary: command });
      if (!approved) {
        // Not an error: the model should adapt, e.g. try a read-only tool instead.
        return "The user denied permission to run this command. Do not retry it.";
      }
      const result = await runCommand(command, ctx.cwd, timeoutMs);
      const status = result.timedOut
        ? `timed out after ${timeoutMs} ms`
        : `exit code ${result.exitCode}`;
      return `${status}\n${truncate(result.output, MAX_CHARS)}`.trimEnd();
    },
  });
}

export const runShellTool = makeRunShellTool();
