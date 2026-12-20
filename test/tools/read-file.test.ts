import { symlink } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readFileTool } from "../../src/tools/read-file.ts";
import { makeContext, makeWorkspace } from "../helpers/workspace.ts";

describe("read_file", () => {
  it("reads a file relative to the workspace", async () => {
    const cwd = await makeWorkspace({ "src/a.txt": "hello" });
    await expect(readFileTool.execute({ path: "src/a.txt" }, makeContext(cwd))).resolves.toBe("hello");
  });

  it("rejects paths that escape the workspace", async () => {
    const cwd = await makeWorkspace({ "a.txt": "x" });
    await expect(readFileTool.execute({ path: "../../etc/passwd" }, makeContext(cwd))).rejects.toThrow(
      /outside the workspace|No such file/,
    );
  });

  it("rejects symlinks that point outside the workspace", async () => {
    const outside = await makeWorkspace({ "secret.txt": "s3cret" });
    const cwd = await makeWorkspace();
    await symlink(path.join(outside, "secret.txt"), path.join(cwd, "link.txt"));
    await expect(readFileTool.execute({ path: "link.txt" }, makeContext(cwd))).rejects.toThrow(
      /outside the workspace/,
    );
  });

  it("reports a missing file as a tool error", async () => {
    const cwd = await makeWorkspace();
    await expect(readFileTool.execute({ path: "nope.txt" }, makeContext(cwd))).rejects.toThrow(
      /No such file/,
    );
  });

  it("validates arguments", async () => {
    const cwd = await makeWorkspace();
    await expect(readFileTool.execute({ file: "a.txt" }, makeContext(cwd))).rejects.toThrow(
      /Invalid arguments/,
    );
  });

  it("truncates large files", async () => {
    const cwd = await makeWorkspace({ "big.txt": "x".repeat(30_000) });
    const out = await readFileTool.execute({ path: "big.txt" }, makeContext(cwd));
    expect(out).toMatch(/\[\.\.\. truncated 10000 characters\]$/);
  });

  it("exposes a JSON Schema without the $schema key", () => {
    expect(readFileTool.spec.parameters).toMatchObject({ type: "object", required: ["path"] });
    expect(readFileTool.spec.parameters).not.toHaveProperty("$schema");
  });
});
