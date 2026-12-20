import { describe, expect, it } from "vitest";
import { BUNDLED_SKILLS_DIR, loadSkills } from "../../src/skills/skill.ts";

describe("bundled skills", () => {
  it("all parse without warnings", async () => {
    const { skills, warnings } = await loadSkills([BUNDLED_SKILLS_DIR]);
    expect(warnings).toEqual([]);
    expect(skills.map((s) => s.name)).toEqual(["commit-message", "explain-codebase"]);
  });
});
