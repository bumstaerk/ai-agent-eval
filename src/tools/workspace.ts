import { realpath } from "node:fs/promises";
import path from "node:path";
import { ToolError } from "./tool.ts";

/**
 * Resolve a model-supplied path and make sure it stays inside the workspace.
 *
 * Uses realpath so a symlink inside the workspace can't point outside it.
 * The target must exist, which is fine for the read-only tools we have today.
 */
export async function resolveInWorkspace(cwd: string, requested: string): Promise<string> {
  const root = await realpath(cwd);
  let resolved: string;
  try {
    resolved = await realpath(path.resolve(root, requested));
  } catch {
    throw new ToolError(`No such file or directory: ${requested}`);
  }
  const rel = path.relative(root, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new ToolError(`Path is outside the workspace: ${requested}`);
  }
  return resolved;
}
