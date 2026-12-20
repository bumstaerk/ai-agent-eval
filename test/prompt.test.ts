import { describe, expect, it } from "vitest";
import { systemPrompt } from "../src/prompt.ts";
import type { Skill } from "../src/skills/skill.ts";

const skill: Skill = { name: "commit-message", description: "Write a commit message.", body: "secret steps", file: "f" };

describe("systemPrompt", () => {
  it("names the workspace root", () => {
    expect(systemPrompt("/repo")).toContain("The workspace root is /repo.");
  });

  it("does not mention skills when there are none", () => {
    expect(systemPrompt("/repo")).not.toMatch(/skill/i);
  });

  it("lists skill names and descriptions, but not their bodies", () => {
    const prompt = systemPrompt("/repo", [skill]);
    expect(prompt).toContain("your first tool call must be load_skill");
    expect(prompt).toContain("- commit-message: Write a commit message.");
    expect(prompt).not.toContain("secret steps");
  });
});
