import { createInterface } from "node:readline/promises";
import { styleText } from "node:util";
import { APIConnectionError, NotFoundError } from "openai";
import { type AgentEvent, runAgent } from "./agent.ts";
import { type Config, parseCliArgs, USAGE } from "./config.ts";
import { OpenAICompatibleModel } from "./model/openai.ts";
import { systemPrompt } from "./prompt.ts";
import { defaultSessionDir, SessionLog } from "./session-log.ts";
import { listDirTool } from "./tools/list-dir.ts";
import { readFileTool } from "./tools/read-file.ts";
import { runShellTool } from "./tools/run-shell.ts";
import type { ConfirmRequest } from "./tools/tool.ts";

const log = (text: string) => process.stderr.write(`${text}\n`);
const dim = (text: string) => styleText("dim", text, { stream: process.stderr });

/** Ask on the terminal. With no terminal attached, deny: never run commands unattended. */
async function confirmOnTerminal(request: ConfirmRequest): Promise<boolean> {
  if (!process.stdin.isTTY) {
    log(dim(`  (denied ${request.tool}: no terminal to ask for permission)`));
    return false;
  }
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  try {
    const answer = await rl.question(`${styleText("yellow", "?", { stream: process.stderr })} Run \`${request.summary}\`? [y/N] `);
    return /^y(es)?$/i.test(answer.trim());
  } finally {
    rl.close();
  }
}

function printEvent(event: AgentEvent): void {
  // Plain mode prints only the final answer, so it stays pipeable; the TUI shows deltas.
  if (event.type === "delta") return;
  if (event.type === "assistant") {
    for (const call of event.message.toolCalls) {
      log(dim(`→ ${call.name}(${call.arguments})`));
    }
    return;
  }
  const firstLine = event.content.split("\n", 1)[0] ?? "";
  const lines = event.content.split("\n").length;
  const summary = `${firstLine.slice(0, 100)}${lines > 1 ? ` (+${lines - 1} lines)` : ""}`;
  log(event.isError ? styleText("red", `  ✗ ${summary}`, { stream: process.stderr }) : dim(`  ✓ ${summary}`));
}

function explainError(err: unknown, config: Config): string {
  if (err instanceof APIConnectionError) {
    return `Could not reach ${config.baseURL}. Is the server running? (for Ollama: \`ollama serve\`)`;
  }
  if (err instanceof NotFoundError) {
    return `Model "${config.model}" not found at ${config.baseURL}. (for Ollama: \`ollama pull ${config.model}\`)`;
  }
  return err instanceof Error ? err.message : String(err);
}

async function main(): Promise<number> {
  const parsed = parseCliArgs(process.argv.slice(2), process.env);
  if (parsed.kind === "help") {
    console.log(USAGE);
    return 0;
  }
  if (parsed.kind === "error") {
    log(`${parsed.message}\n\n${USAGE}`);
    return 2;
  }
  const { config } = parsed;
  const cwd = process.cwd();
  const model = new OpenAICompatibleModel({
    model: config.model,
    baseURL: config.baseURL,
    ...(config.apiKey ? { apiKey: config.apiKey } : {}),
  });

  const sessionDir = process.env.AGENT_SESSION_DIR || defaultSessionDir(process.env);
  const session = new SessionLog(sessionDir, {
    model: config.model,
    baseURL: config.baseURL,
    cwd,
    prompt: config.prompt,
  });

  log(dim(`${config.model} @ ${config.baseURL}`));
  try {
    const result = await runAgent(config.prompt, {
      model,
      tools: [readFileTool, listDirTool, runShellTool],
      context: { cwd, confirm: confirmOnTerminal },
      systemPrompt: systemPrompt(cwd),
      maxSteps: config.maxSteps,
      onEvent: (event) => {
        session.onEvent(event);
        printEvent(event);
      },
    });
    session.end(result);
    if (result.stopReason === "max_steps") {
      log(styleText("red", `Stopped after ${result.steps} steps without a final answer.`, { stream: process.stderr }));
      return 1;
    }
    console.log(result.answer);
    return 0;
  } catch (err) {
    session.fail(err);
    log(styleText("red", `Error: ${explainError(err, config)}`, { stream: process.stderr }));
    return 1;
  } finally {
    log(dim(`session log: ${session.file}`));
  }
}

process.exitCode = await main();
