import { symlink } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { searchTool } from "../../src/tools/search.ts";
import { makeContext, makeWorkspace } from "../helpers/workspace.ts";

const search = (cwd: string, args: Record<string, unknown>) => searchTool.execute(args, makeContext(cwd));

describe("search", () => {
  it("finds matching lines with path and line number, case-insensitively", async () => {
    const cwd = await makeWorkspace({
      "src/model/stream.ts": "import x;\nexport class StreamAccumulator {\n}",
      "src/other.ts": "const acc = new streamaccumulator();",
    });
    await expect(search(cwd, { query: "StreamAccumulator" })).resolves.toBe(
      "src/model/stream.ts:2: export class StreamAccumulator {\nsrc/other.ts:1: const acc = new streamaccumulator();",
    );
  });

  it("treats the query as plain text, not a regex", async () => {
    const cwd = await makeWorkspace({ "a.ts": "f(x)\nfx" });
    await expect(search(cwd, { query: "f(x)" })).resolves.toBe("a.ts:1: f(x)");
  });

  it("skips .git, node_modules and build output", async () => {
    const cwd = await makeWorkspace({
      "src/a.ts": "needle",
      ".git/config": "needle",
      "node_modules/pkg/index.js": "needle",
      "dist/a.js": "needle",
    });
    await expect(search(cwd, { query: "needle" })).resolves.toBe("src/a.ts:1: needle");
  });

  it("skips binary files", async () => {
    const cwd = await makeWorkspace({ "img.bin": "needle\0\0", "a.txt": "needle" });
    await expect(search(cwd, { query: "needle" })).resolves.toBe("a.txt:1: needle");
  });

  it("searches only inside the given path, which may be a file", async () => {
    const cwd = await makeWorkspace({ "src/a.ts": "needle", "test/a.ts": "needle" });
    await expect(search(cwd, { query: "needle", path: "test" })).resolves.toBe("test/a.ts:1: needle");
    await expect(search(cwd, { query: "needle", path: "src/a.ts" })).resolves.toBe("src/a.ts:1: needle");
  });

  it("says so when nothing matches", async () => {
    const cwd = await makeWorkspace({ "a.ts": "hello" });
    await expect(search(cwd, { query: "nope" })).resolves.toBe('No matches for "nope".');
  });

  it("caps the number of matches and reports the rest", async () => {
    const cwd = await makeWorkspace({ "a.txt": "hit\n".repeat(60) });
    const lines = (await search(cwd, { query: "hit" })).split("\n");
    expect(lines).toHaveLength(51);
    expect(lines.at(-1)).toBe("[... 10 more matches; use a more specific query or path]");
  });

  it("does not follow symlinks out of the workspace", async () => {
    const outside = await makeWorkspace({ "secret.txt": "needle" });
    const cwd = await makeWorkspace({ "a.txt": "nothing" });
    await symlink(outside, path.join(cwd, "linked"));
    await expect(search(cwd, { query: "needle" })).resolves.toBe('No matches for "needle".');
  });

  it("rejects paths outside the workspace", async () => {
    const cwd = await makeWorkspace();
    await expect(search(cwd, { query: "x", path: ".." })).rejects.toThrow(/outside the workspace/);
  });
});
