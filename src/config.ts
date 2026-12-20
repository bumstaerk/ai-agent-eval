import { parseArgs } from "node:util";

export interface Config {
  prompt: string;
  model: string;
  baseURL: string;
  apiKey: string | undefined;
  maxSteps: number;
  /** Force plain output even in a terminal. */
  plain: boolean;
}

export const DEFAULTS = {
  model: "gpt-oss:20b",
  baseURL: "http://localhost:11434/v1",
  maxSteps: 20,
} as const;

export const USAGE = `Usage: agent [options] "<prompt>"

Options:
  -m, --model <name>     Model name (env AGENT_MODEL, default ${DEFAULTS.model})
      --base-url <url>   OpenAI-compatible endpoint (env AGENT_BASE_URL, default ${DEFAULTS.baseURL})
      --max-steps <n>    Maximum model calls per run (default ${DEFAULTS.maxSteps})
      --plain            Plain output instead of the TUI (automatic when piped)
  -h, --help             Show this help

The API key, if your endpoint needs one (e.g. OpenRouter), is read from AGENT_API_KEY.
Session logs (JSONL) go to $AGENT_SESSION_DIR, default $XDG_STATE_HOME/ai-agent-eval/sessions.`;

export type ParseResult = { kind: "run"; config: Config } | { kind: "help" } | { kind: "error"; message: string };

/** Pure function of argv and env so it can be unit tested. */
export function parseCliArgs(argv: string[], env: NodeJS.ProcessEnv): ParseResult {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        model: { type: "string", short: "m" },
        "base-url": { type: "string" },
        "max-steps": { type: "string" },
        plain: { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (err) {
    return { kind: "error", message: err instanceof Error ? err.message : String(err) };
  }
  const { values, positionals } = parsed;
  if (values.help) return { kind: "help" };

  const prompt = positionals.join(" ").trim();
  if (!prompt) return { kind: "error", message: "Missing prompt." };

  const maxSteps = Number(values["max-steps"] ?? DEFAULTS.maxSteps);
  if (!Number.isInteger(maxSteps) || maxSteps < 1) {
    return { kind: "error", message: "--max-steps must be a positive integer." };
  }

  return {
    kind: "run",
    config: {
      prompt,
      model: values.model ?? env.AGENT_MODEL ?? DEFAULTS.model,
      baseURL: values["base-url"] ?? env.AGENT_BASE_URL ?? DEFAULTS.baseURL,
      apiKey: env.AGENT_API_KEY,
      maxSteps,
      plain: values.plain ?? false,
    },
  };
}
