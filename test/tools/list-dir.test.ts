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

  it("hides .git and node_modules but says they exist", async () => {
    const cwd = await makeWorkspace({
      ".git/HEAD": "",
      "node_modules/x/index.js": "",
      ".github/workflows/ci.yml": "",
      "a.txt": "",
    });
    await expect(listDirTool.execute({}, makeContext(cwd))).resolves.toBe(
      ".github/\na.txt\n[hidden: .git/, node_modules/; pass include_hidden to show]",
    );
  });

  it("shows hidden entries with include_hidden", async () => {
    const cwd = await makeWorkspace({ ".git/HEAD": "", "a.txt": "" });
    await expect(listDirTool.execute({ include_hidden: true }, makeContext(cwd))).resolves.toBe(
      ".git/\na.txt",
    );
  });

  it("reports an empty directory", async () => {
    const cwd = await makeWorkspace();
    await expect(listDirTool.execute({}, makeContext(cwd))).resolves.toBe("(empty directory)");
  });

  it("rejects paths outside the workspace", async () => {
    const cwd = await makeWorkspace();
    await expect(listDirTool.execute({ path: ".." }, makeContext(cwd))).rejects.toThrow(
      /outside the workspace/,
    );
  });
});
