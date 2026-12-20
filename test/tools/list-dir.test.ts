import { describe, expect, it } from "vitest";
import { listDirTool } from "../../src/tools/list-dir.ts";
import { makeContext, makeWorkspace } from "../helpers/workspace.ts";

describe("list_dir", () => {
  it("lists directories first, marked with a slash", async () => {
    const cwd = await makeWorkspace({ "b.txt": "", "a.txt": "", "src/index.ts": "" });
    await expect(listDirTool.execute({}, makeContext(cwd))).resolves.toBe("src/\na.txt\nb.txt");
  });

  it("lists a subdirectory", async () => {
    const cwd = await makeWorkspace({ "src/index.ts": "" });
    await expect(listDirTool.execute({ path: "src" }, makeContext(cwd))).resolves.toBe("index.ts");
  });

  it("rejects paths outside the workspace", async () => {
    const cwd = await makeWorkspace();
    await expect(listDirTool.execute({ path: ".." }, makeContext(cwd))).rejects.toThrow(
      /outside the workspace/,
    );
  });
});
