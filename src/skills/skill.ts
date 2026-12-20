import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export interface Skill {
  /** Lowercase id, e.g. "explain-codebase". Matches its folder name. */
  name: string;
  /** One line: when to use it. This is all the model sees until it loads the skill. */
  description: string;
  /** Markdown instructions, returned by load_skill. */
  body: string;
  /** Where it was loaded from, for messages. */
  file: string;
}

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * Skills that ship with the agent, in the repo's top-level skills/ folder.
 * Resolved from this file, not the cwd, so they are found from any directory.
 * Two levels up works from both src/skills/ and dist/skills/.
 */
export const BUNDLED_SKILLS_DIR = fileURLToPath(new URL("../../skills/", import.meta.url));

/** Project-specific skills in the workspace. They override bundled skills with the same name. */
export function projectSkillsDir(cwd: string): string {
  return path.join(cwd, ".agent", "skills");
}

/**
 * Parse a SKILL.md: a frontmatter block of flat `key: value` lines between
 * `---` fences, then the body. Deliberately not full YAML: skills only need two
 * strings, and a small strict parser gives clearer errors than a YAML library.
 */
export function parseSkill(source: string, file: string): Skill {
  const text = source.replace(/\r\n/g, "\n");
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)([\s\S]*)$/.exec(text);
  if (!match) throw new Error(`${file}: missing frontmatter (--- name/description --- at the top)`);
  const [, header = "", body = ""] = match;

  const fields: Record<string, string> = {};
  for (const [i, line] of header.split("\n").entries()) {
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (!kv) throw new Error(`${file}: frontmatter line ${i + 1} is not "key: value": ${line}`);
    const [, key = "", raw = ""] = kv;
    fields[key] = raw.trim().replace(/^(["'])(.*)\1$/, "$2");
  }

  const { name, description } = fields;
  if (!name) throw new Error(`${file}: frontmatter needs a name`);
  if (!NAME.test(name)) throw new Error(`${file}: name "${name}" must be lowercase words joined by hyphens`);
  if (!description) throw new Error(`${file}: frontmatter needs a description`);
  if (!body.trim()) throw new Error(`${file}: the skill has no instructions after the frontmatter`);
  return { name, description, body: body.trim(), file };
}

export interface LoadResult {
  skills: Skill[];
  /** Problems with individual skills. They are skipped, not fatal. */
  warnings: string[];
}

/**
 * Load `<dir>/<name>/SKILL.md` from each directory. Later directories win, so
 * project skills can override bundled ones with the same name. Missing
 * directories are fine: most projects will not have any skills.
 */
export async function loadSkills(dirs: readonly string[]): Promise<LoadResult> {
  const byName = new Map<string, Skill>();
  const warnings: string[] = [];

  for (const dir of dirs) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries.filter((e) => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
      const file = path.join(dir, entry.name, "SKILL.md");
      let source;
      try {
        source = await readFile(file, "utf8");
      } catch {
        continue; // a folder without SKILL.md is not a skill
      }
      try {
        const skill = parseSkill(source, file);
        if (skill.name !== entry.name) {
          throw new Error(`${file}: name "${skill.name}" does not match its folder "${entry.name}"`);
        }
        byName.set(skill.name, skill);
      } catch (err) {
        warnings.push(err instanceof Error ? err.message : String(err));
      }
    }
  }

  return { skills: [...byName.values()].sort((a, b) => a.name.localeCompare(b.name)), warnings };
}
