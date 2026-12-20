import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { HIDDEN_BY_DEFAULT } from "./list-dir.ts";
import { defineTool } from "./tool.ts";
import { resolveInWorkspace } from "./workspace.ts";

const MAX_MATCHES = 50;
const MAX_LINE_CHARS = 200;
const MAX_FILE_BYTES = 1_000_000;
/** Dependencies, VCS data and build output: searching them mostly finds copies of src/. */
const SKIP_DIRS: ReadonlySet<string> = new Set([...HIDDEN_BY_DEFAULT, "dist", "build", "coverage"]);

/** All regular files under `dir`, sorted, skipping SKIP_DIRS. Symlinks are not followed. */
async function* walk(dir: string): AsyncGenerator<string> {
  const entries = await readdir(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) yield* walk(full);
    } else if (entry.isFile()) {
      yield full;
    }
  }
}

export const searchTool = defineTool({
  name: "search",
  description:
    "Search file contents in the workspace for a piece of text (plain text, not a regex; case-insensitive). " +
    "Returns matching lines as path:line: text. Use it to find where something is defined or used " +
    "instead of guessing file paths.",
  schema: z.object({
    query: z.string().min(1).describe("Text to look for, e.g. 'class StreamAccumulator'"),
    path: z.string().default(".").describe("File or directory to search in, relative to the workspace root"),
  }),
  async run({ query, path: target }, ctx) {
    const root = await resolveInWorkspace(ctx.cwd, ".");
    const start = await resolveInWorkspace(ctx.cwd, target);
    const files = (await stat(start)).isDirectory() ? walk(start) : [start];
    const needle = query.toLowerCase();

    const matches: string[] = [];
    let total = 0;
    for await (const file of files) {
      if ((await stat(file)).size > MAX_FILE_BYTES) continue;
      const content = await readFile(file, "utf8");
      if (content.includes("\0")) continue; // binary
      const rel = path.relative(root, file);
      for (const [i, line] of content.split("\n").entries()) {
        if (!line.toLowerCase().includes(needle)) continue;
        total++;
        if (matches.length < MAX_MATCHES) matches.push(`${rel}:${i + 1}: ${line.trim().slice(0, MAX_LINE_CHARS)}`);
      }
    }

    if (total === 0) return `No matches for "${query}".`;
    if (total > matches.length) {
      matches.push(`[... ${total - matches.length} more matches; use a more specific query or path]`);
    }
    return matches.join("\n");
  },
});
