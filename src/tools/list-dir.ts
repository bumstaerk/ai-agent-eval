import { readdir } from "node:fs/promises";
import { z } from "zod";
import { defineTool } from "./tool.ts";
import { resolveInWorkspace } from "./workspace.ts";

const MAX_ENTRIES = 500;

export const listDirTool = defineTool({
  name: "list_dir",
  description:
    "List the entries of a directory in the workspace (not recursive). Directories end with '/'.",
  schema: z.object({
    path: z.string().default(".").describe("Directory relative to the workspace root"),
  }),
  async run({ path }, ctx) {
    const dir = await resolveInWorkspace(ctx.cwd, path);
    const entries = await readdir(dir, { withFileTypes: true });
    const names = entries
      .map((e) => (e.isDirectory() ? `${e.name}/` : e.name))
      .sort((a, b) => Number(b.endsWith("/")) - Number(a.endsWith("/")) || a.localeCompare(b));
    if (names.length === 0) return "(empty directory)";
    const shown = names.slice(0, MAX_ENTRIES).join("\n");
    const hidden = names.length - MAX_ENTRIES;
    return hidden > 0 ? `${shown}\n[... ${hidden} more entries]` : shown;
  },
});
