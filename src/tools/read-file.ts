import { readFile, stat } from "node:fs/promises";
import { z } from "zod";
import { defineTool, ToolError, truncate } from "./tool.ts";
import { resolveInWorkspace } from "./workspace.ts";

const MAX_CHARS = 20_000;

export const readFileTool = defineTool({
  name: "read_file",
  description: "Read a UTF-8 text file in the workspace. Paths are relative to the workspace root.",
  schema: z.object({
    path: z.string().describe("File path relative to the workspace root, e.g. 'src/index.ts'"),
  }),
  async run({ path }, ctx) {
    const file = await resolveInWorkspace(ctx.cwd, path);
    if ((await stat(file)).isDirectory()) {
      throw new ToolError(`${path} is a directory; use list_dir instead`);
    }
    const content = await readFile(file, "utf8");
    if (content.includes("\0")) throw new ToolError(`${path} looks like a binary file`);
    return truncate(content, MAX_CHARS);
  },
});
