import { z } from "zod";
import type { Skill } from "../skills/skill.ts";
import { defineTool, type Tool } from "./tool.ts";

/**
 * The model only sees skill names and descriptions in the system prompt. It calls
 * this tool to get the full instructions when a task matches, which keeps the
 * context small however many skills exist.
 *
 * `name` is an enum of the real skill names, so the JSON Schema tells the model the
 * valid values and zod rejects anything else. Returns undefined when there are no skills.
 */
export function makeLoadSkillTool(skills: readonly Skill[]): Tool | undefined {
  const [first, ...rest] = skills.map((s) => s.name);
  if (first === undefined) return undefined;

  return defineTool({
    name: "load_skill",
    description: "Load the full instructions of a skill listed in the system prompt.",
    schema: z.object({
      name: z.enum([first, ...rest]).describe("The skill's name"),
    }),
    async run({ name }) {
      const skill = skills.find((s) => s.name === name);
      // Unreachable: zod only lets listed names through.
      if (!skill) throw new Error(`Unknown skill: ${name}`);
      return `Instructions for the skill "${skill.name}". Follow them for the current task.\n\n${skill.body}`;
    },
  });
}
