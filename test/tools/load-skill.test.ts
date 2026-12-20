import { describe, expect, it } from "vitest";
import type { Skill } from "../../src/skills/skill.ts";
import { makeLoadSkillTool } from "../../src/tools/load-skill.ts";
import { makeContext } from "../helpers/workspace.ts";

const skills: Skill[] = [
  { name: "commit-message", description: "d", body: "1. Run git diff --staged.", file: "f" },
  { name: "explain-codebase", description: "d", body: "1. Read the README.", file: "f" },
];
const ctx = makeContext("/unused");

describe("load_skill", () => {
  it("is not created when there are no skills", () => {
    expect(makeLoadSkillTool([])).toBeUndefined();
  });

  it("tells the model the valid names as an enum", () => {
    const tool = makeLoadSkillTool(skills);
    expect(tool?.spec.parameters).toMatchObject({
      properties: { name: { enum: ["commit-message", "explain-codebase"] } },
    });
  });

  it("returns the skill's instructions", async () => {
    const out = await makeLoadSkillTool(skills)?.execute({ name: "commit-message" }, ctx);
    expect(out).toMatch(/^Instructions for the skill "commit-message"/);
    expect(out).toContain("1. Run git diff --staged.");
  });

  it("rejects names that are not skills", async () => {
    await expect(makeLoadSkillTool(skills)?.execute({ name: "deploy" }, ctx)).rejects.toThrow(/Invalid arguments/);
  });
});
