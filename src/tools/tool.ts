import { z } from "zod";
import type { ToolSpec } from "../model/types.ts";

export interface ConfirmRequest {
  tool: string;
  /** Short, human-readable description of what is about to happen. */
  summary: string;
}

/** Everything a tool may touch from the outside world. Injected so tests can fake it. */
export interface ToolContext {
  /** Workspace root. File tools refuse paths outside it. */
  cwd: string;
  /** Ask the user for permission. Resolves to false if denied. */
  confirm: (request: ConfirmRequest) => Promise<boolean>;
}

/** A tool with its argument type erased, so tools can live in one list. */
export interface Tool {
  spec: ToolSpec;
  /** Validates raw (model-produced) arguments, then runs the tool. */
  execute: (rawArgs: unknown, ctx: ToolContext) => Promise<string>;
}

/** Thrown for problems the model caused and can fix (bad args, missing file...). */
export class ToolError extends Error {
  override name = "ToolError";
}

interface ToolDefinition<S extends z.ZodType> {
  name: string;
  description: string;
  schema: S;
  run: (args: z.infer<S>, ctx: ToolContext) => Promise<string>;
}

/**
 * One zod schema drives both the JSON Schema sent to the model and the
 * validation of what comes back, so the two can never drift apart.
 */
export function defineTool<S extends z.ZodType>(def: ToolDefinition<S>): Tool {
  const { $schema: _ignored, ...parameters } = z.toJSONSchema(def.schema);
  return {
    spec: { name: def.name, description: def.description, parameters },
    async execute(rawArgs, ctx) {
      const parsed = def.schema.safeParse(rawArgs);
      if (!parsed.success) {
        throw new ToolError(`Invalid arguments: ${z.prettifyError(parsed.error)}`);
      }
      return def.run(parsed.data, ctx);
    },
  };
}

/** Keep tool output inside a budget so one big file can't blow the context window. */
export function truncate(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const omitted = text.length - maxChars;
  return `${text.slice(0, maxChars)}\n[... truncated ${omitted} characters]`;
}
