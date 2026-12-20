import { describe, expect, it } from "vitest";
import { loadSkills, parseSkill } from "../../src/skills/skill.ts";
import { makeWorkspace } from "../helpers/workspace.ts";

const valid = `---
name: explain-codebase
description: Use when asked what a repository does.
---
# Steps
1. Read the README.
`;

describe("parseSkill", () => {
  it("parses frontmatter and body", () => {
    expect(parseSkill(valid, "SKILL.md")).toEqual({
      name: "explain-codebase",
      description: "Use when asked what a repository does.",
      body: "# Steps\n1. Read the README.",
      file: "SKILL.md",
    });
  });

  it("accepts CRLF line endings, quotes, comments and unknown keys", () => {
    const source = '---\r\n# a comment\r\nname: "x"\r\ndescription: \'Does x: well\'\r\nversion: 2\r\n---\r\nBody\r\n';
    expect(parseSkill(source, "f")).toMatchObject({ name: "x", description: "Does x: well", body: "Body" });
  });

  it.each([
    ["no frontmatter", "# Just markdown", /missing frontmatter/],
    ["no name", "---\ndescription: d\n---\nBody", /needs a name/],
    ["bad name", "---\nname: Explain Code\ndescription: d\n---\nBody", /lowercase words/],
    ["no description", "---\nname: x\n---\nBody", /needs a description/],
    ["empty body", "---\nname: x\ndescription: d\n---\n\n", /no instructions/],
    ["nested yaml", "---\nname: x\ndescription: d\n  - item\n---\nBody", /line 3 is not "key: value"/],
  ])("rejects %s", (_label, source, error) => {
    expect(() => parseSkill(source, "f")).toThrow(error);
  });
});

describe("loadSkills", () => {
  it("loads <dir>/<name>/SKILL.md, sorted by name", async () => {
    const dir = await makeWorkspace({
      "b-skill/SKILL.md": "---\nname: b-skill\ndescription: B\n---\nDo B",
      "a-skill/SKILL.md": "---\nname: a-skill\ndescription: A\n---\nDo A",
      "not-a-skill/notes.md": "ignored",
    });
    const { skills, warnings } = await loadSkills([dir]);
    expect(skills.map((s) => s.name)).toEqual(["a-skill", "b-skill"]);
    expect(warnings).toEqual([]);
  });

  it("lets later directories override earlier ones by name", async () => {
    const bundled = await makeWorkspace({ "x/SKILL.md": "---\nname: x\ndescription: bundled\n---\nB" });
    const project = await makeWorkspace({ "x/SKILL.md": "---\nname: x\ndescription: project\n---\nP" });
    const { skills } = await loadSkills([bundled, project]);
    expect(skills).toHaveLength(1);
    expect(skills[0]?.description).toBe("project");
  });

  it("skips broken skills with a warning", async () => {
    const dir = await makeWorkspace({
      "good/SKILL.md": "---\nname: good\ndescription: G\n---\nOk",
      "bad/SKILL.md": "no frontmatter",
      "renamed/SKILL.md": "---\nname: other\ndescription: R\n---\nOk",
    });
    const { skills, warnings } = await loadSkills([dir]);
    expect(skills.map((s) => s.name)).toEqual(["good"]);
    expect(warnings).toHaveLength(2);
    expect(warnings.join("\n")).toMatch(/missing frontmatter[\s\S]*does not match its folder "renamed"/);
  });

  it("ignores directories that do not exist", async () => {
    await expect(loadSkills(["/nonexistent/skills"])).resolves.toEqual({ skills: [], warnings: [] });
  });
});
