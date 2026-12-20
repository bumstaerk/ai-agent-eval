import { describe, expect, it } from "vitest";
import { DEFAULTS, parseCliArgs } from "../src/config.ts";

describe("parseCliArgs", () => {
  it("uses defaults", () => {
    expect(parseCliArgs(["what does this repo do?"], {})).toEqual({
      kind: "run",
      config: { prompt: "what does this repo do?", ...DEFAULTS, apiKey: undefined, plain: false },
    });
  });

  it("joins unquoted words into one prompt", () => {
    const result = parseCliArgs(["explain", "src/agent.ts"], {});
    expect(result).toMatchObject({ config: { prompt: "explain src/agent.ts" } });
  });

  it("prefers flags over env over defaults", () => {
    const env = { AGENT_MODEL: "env-model", AGENT_BASE_URL: "http://env", AGENT_API_KEY: "k" };
    expect(parseCliArgs(["hi"], env)).toMatchObject({
      config: { model: "env-model", baseURL: "http://env", apiKey: "k" },
    });
    expect(parseCliArgs(["-m", "flag-model", "--base-url", "http://flag", "hi"], env)).toMatchObject({
      config: { model: "flag-model", baseURL: "http://flag" },
    });
  });

  it("parses --plain", () => {
    expect(parseCliArgs(["--plain", "hi"], {})).toMatchObject({ config: { plain: true } });
  });

  it("returns help and errors instead of exiting", () => {
    expect(parseCliArgs(["--help"], {})).toEqual({ kind: "help" });
    expect(parseCliArgs([], {})).toMatchObject({ kind: "error", message: "Missing prompt." });
    expect(parseCliArgs(["--max-steps", "0", "hi"], {})).toMatchObject({ kind: "error" });
    expect(parseCliArgs(["--bogus", "hi"], {})).toMatchObject({ kind: "error" });
  });
});
