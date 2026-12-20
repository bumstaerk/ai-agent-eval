import { createInterface } from "node:readline/promises";
import { styleText } from "node:util";
import type { AgentEvent } from "../agent.ts";
import { formatArgs, summarizeResult } from "../format.ts";
import type { ConfirmRequest } from "../tools/tool.ts";
import type { Ui } from "./types.ts";

const log = (text: string) => process.stderr.write(`${text}\n`);
const style = (format: Parameters<typeof styleText>[0], text: string) =>
  styleText(format, text, { stream: process.stderr });

/** Ask on the terminal. With no terminal attached, deny: never run commands unattended. */
async function confirmOnTerminal(request: ConfirmRequest): Promise<boolean> {
  if (!process.stdin.isTTY) {
    log(style("dim", `  (denied ${request.tool}: no terminal to ask for permission)`));
    return false;
  }
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  try {
    const answer = await rl.question(`${style("yellow", "?")} Run \`${request.summary}\`? [y/N] `);
    return /^y(es)?$/i.test(answer.trim());
  } finally {
    rl.close();
  }
}

function printEvent(event: AgentEvent): void {
  // Plain mode prints only the final answer to stdout, so it stays pipeable.
  if (event.type === "delta") return;
  if (event.type === "assistant") {
    for (const call of event.message.toolCalls) log(style("dim", `→ ${call.name}(${formatArgs(call.arguments)})`));
    return;
  }
  const summary = summarizeResult(event.content);
  log(event.isError ? style("red", `  ✗ ${summary}`) : style("dim", `  ✓ ${summary}`));
}

/** Trace on stderr, answer on stdout. Used when piped, in CI and with --plain. */
export function createPlainUi(header: string): Ui {
  log(style("dim", header));
  return {
    onEvent: printEvent,
    confirm: confirmOnTerminal,
    finish(result) {
      if (result.stopReason === "max_steps") {
        log(style("red", `Stopped after ${result.steps} steps without a final answer.`));
      } else {
        console.log(result.answer);
      }
    },
    fail: (message) => log(style("red", `Error: ${message}`)),
    closed: async () => {},
  };
}
