import { describe, expect, it, vi } from "vitest";
import { makeRunShellTool, runShellTool } from "../../src/tools/run-shell.ts";
import { makeContext, makeWorkspace } from "../helpers/workspace.ts";

describe("run_shell", () => {
  it("asks for confirmation and runs in the workspace", async () => {
    const cwd = await makeWorkspace({ "hello.txt": "" });
    const confirm = vi.fn(async () => true);
    const out = await runShellTool.execute({ command: "ls" }, makeContext(cwd, { confirm }));
    expect(confirm).toHaveBeenCalledWith({ tool: "run_shell", summary: "ls" });
    expect(out).toBe("exit code 0\nhello.txt");
  });

  it("does not run the command when denied", async () => {
    const cwd = await makeWorkspace();
    const ctx = makeContext(cwd, { confirm: async () => false });
    const out = await runShellTool.execute({ command: "touch created.txt && ls" }, ctx);
    expect(out).toMatch(/denied/);
    const listing = await runShellTool.execute({ command: "ls" }, makeContext(cwd));
    expect(listing).toBe("exit code 0");
  });

  it("reports non-zero exit codes and stderr", async () => {
    const cwd = await makeWorkspace();
    const out = await runShellTool.execute({ command: "echo oops >&2; exit 3" }, makeContext(cwd));
    expect(out).toBe("exit code 3\noops");
  });

  it("kills commands that exceed the timeout", async () => {
    const cwd = await makeWorkspace();
    const tool = makeRunShellTool(200);
    const out = await tool.execute({ command: "sleep 5" }, makeContext(cwd));
    expect(out).toBe("timed out after 200 ms");
  });

  it("closes stdin so interactive commands do not hang", async () => {
    const cwd = await makeWorkspace();
    const out = await runShellTool.execute({ command: "cat" }, makeContext(cwd));
    expect(out).toBe("exit code 0");
  });
});
