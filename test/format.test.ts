import { describe, expect, it } from "vitest";
import { formatArgs, summarizeResult } from "../src/format.ts";

describe("summarizeResult", () => {
  it("keeps a one-line result", () => expect(summarizeResult("exit code 0")).toBe("exit code 0"));
  it("counts the lines left out", () => expect(summarizeResult("src/\na.txt\nb.txt")).toBe("src/ (+2 lines)"));
  it("cuts a long first line", () => expect(summarizeResult("x".repeat(200), 10)).toBe("xxxxxxxxxx"));
});

describe("formatArgs", () => {
  it("collapses whitespace", () => expect(formatArgs('{\n  "path": "."\n}')).toBe('{ "path": "." }'));
  it("cuts long arguments with an ellipsis", () => expect(formatArgs("abcdef", 4)).toBe("abc…"));
});
