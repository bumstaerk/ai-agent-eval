import { styleText } from "node:util";
import { APIConnectionError, NotFoundError } from "openai";
import { runAgent } from "./agent.ts";
import { type Config, parseCliArgs, USAGE } from "./config.ts";
import { OpenAICompatibleModel } from "./model/openai.ts";
import { systemPrompt } from "./prompt.ts";
import { defaultSessionDir, SessionLog } from "./session-log.ts";
import { BUNDLED_SKILLS_DIR, loadSkills, projectSkillsDir } from "./skills/skill.ts";
import { listDirTool } from "./tools/list-dir.ts";
import { makeLoadSkillTool } from "./tools/load-skill.ts";
import { readFileTool } from "./tools/read-file.ts";
import { runShellTool } from "./tools/run-shell.ts";
import { searchTool } from "./tools/search.ts";
import { mountTui } from "./tui/mount.tsx";
import { createPlainUi } from "./ui/plain.ts";
import type { Ui } from "./ui/types.ts";

function explainError(err: unknown, config: Config): string {
  if (err instanceof APIConnectionError) {
    return `Could not reach ${config.baseURL}. Is the server running? (for Ollama: \`ollama serve\`)`;
  }
  if (err instanceof NotFoundError) {
    return `Model "${config.model}" not found at ${config.baseURL}. (for Ollama: \`ollama pull ${config.model}\`)`;
  }
  return err instanceof Error ? err.message : String(err);
}

/** The TUI needs a terminal for both input (key presses) and output (redrawing). */
function chooseUi(config: Config, header: string): Ui {
  const interactive = process.stdin.isTTY && process.stdout.isTTY;
  if (config.plain || !interactive) return createPlainUi(header);
  return mountTui(config.prompt, header, () => process.exit(130));
}

async function main(): Promise<number> {
  const parsed = parseCliArgs(process.argv.slice(2), process.env);
  if (parsed.kind === "help") {
    console.log(USAGE);
    return 0;
  }
  if (parsed.kind === "error") {
    process.stderr.write(`${parsed.message}\n\n${USAGE}\n`);
    return 2;
  }
  const { config } = parsed;
  const cwd = process.cwd();
  const model = new OpenAICompatibleModel({
    model: config.model,
    baseURL: config.baseURL,
    ...(config.apiKey ? { apiKey: config.apiKey } : {}),
  });
  const { skills, warnings } = await loadSkills([BUNDLED_SKILLS_DIR, projectSkillsDir(cwd)]);
  // Before the UI starts, so the TUI does not draw over them.
  for (const warning of warnings) process.stderr.write(`warning: skipped skill: ${warning}\n`);
  const loadSkillTool = makeLoadSkillTool(skills);

  const session = new SessionLog(process.env.AGENT_SESSION_DIR || defaultSessionDir(process.env), {
    model: config.model,
    baseURL: config.baseURL,
    cwd,
    prompt: config.prompt,
    skills: skills.map((s) => s.name),
  });
  const skillNote = skills.length > 0 ? ` · skills: ${skills.map((s) => s.name).join(", ")}` : "";
  const ui = chooseUi(config, `${config.model} @ ${config.baseURL}${skillNote}`);

  let exitCode: number;
  try {
    const result = await runAgent(config.prompt, {
      model,
      tools: [readFileTool, listDirTool, searchTool, runShellTool, ...(loadSkillTool ? [loadSkillTool] : [])],
      context: { cwd, confirm: ui.confirm },
      systemPrompt: systemPrompt(cwd, skills),
      maxSteps: config.maxSteps,
      onEvent: (event) => {
        session.onEvent(event);
        ui.onEvent(event);
      },
    });
    session.end(result);
    ui.finish(result);
    exitCode = result.stopReason === "done" ? 0 : 1;
  } catch (err) {
    session.fail(err);
    ui.fail(explainError(err, config));
    exitCode = 1;
  }
  await ui.closed();
  process.stderr.write(`${styleText("dim", `session log: ${session.file}`, { stream: process.stderr })}\n`);
  return exitCode;
}

process.exitCode = await main();
