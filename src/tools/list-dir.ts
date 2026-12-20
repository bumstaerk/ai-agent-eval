import { readdir } from "node:fs/promises";
import { z } from "zod";
import { defineTool } from "./tool.ts";
import { resolveInWorkspace } from "./workspace.ts";

const MAX_ENTRIES = 500;

/** Large, rarely useful directories. Hidden by default so small models don't waste steps on them. */
export const HIDDEN_BY_DEFAULT: ReadonlySet<string> = new Set([".git", "node_modules"]);

export const listDirTool = defineTool({
  name: "list_dir",
  description:
    "List the entries of a directory in the workspace (not recursive). Directories end with '/'. " +
    ".git and node_modules are hidden unless include_hidden is true.",
  schema: z.object({
    path: z.string().default(".").describe("Directory relative to the workspace root"),
    include_hidden: z
      .boolean()
      .default(false)
      .describe("Also list .git and node_modules"),
  }),
  async run({ path, include_hidden }, ctx) {
    const dir = await resolveInWorkspace(ctx.cwd, path);
    const entries = await readdir(dir, { withFileTypes: true });
    const toName = (e: (typeof entries)[number]) => (e.isDirectory() ? `${e.name}/` : e.name);

    const hidden = include_hidden ? [] : entries.filter((e) => HIDDEN_BY_DEFAULT.has(e.name));
    const names = entries
      .filter((e) => !hidden.includes(e))
      .map(toName)
      .sort((a, b) => Number(b.endsWith("/")) - Number(a.endsWith("/")) || a.localeCompare(b));

    const lines = names.length > 0 ? names.slice(0, MAX_ENTRIES) : ["(empty directory)"];
    if (names.length > MAX_ENTRIES) lines.push(`[... ${names.length - MAX_ENTRIES} more entries]`);
    // Say what was hidden, so the model knows it exists and how to see it.
    if (hidden.length > 0) {
      lines.push(`[hidden: ${hidden.map(toName).sort().join(", ")}; pass include_hidden to show]`);
    }
    return lines.join("\n");
  },
});
