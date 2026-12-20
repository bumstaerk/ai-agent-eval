import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { OpenAICompatibleModel } from "../../src/model/openai.ts";

/**
 * Drives the real `openai` SDK against a local stub server, so the adapter's
 * wire format is tested end to end without needing Ollama.
 */
let server: Server;
let baseURL: string;
const requests: Record<string, unknown>[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      requests.push(JSON.parse(body));
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          id: "x",
          object: "chat.completion",
          created: 0,
          model: "stub",
          choices: [
            {
              index: 0,
              finish_reason: "tool_calls",
              message: {
                role: "assistant",
                content: null,
                tool_calls: [
                  { id: "call_1", type: "function", function: { name: "list_dir", arguments: "{}" } },
                ],
              },
            },
          ],
        }),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe("OpenAICompatibleModel", () => {
  it("sends messages and tools, and parses tool calls", async () => {
    const model = new OpenAICompatibleModel({ model: "stub", baseURL });
    const reply = await model.complete(
      [{ role: "user", content: "hi" }],
      [{ name: "list_dir", description: "list", parameters: { type: "object" } }],
    );

    expect(reply).toEqual({
      role: "assistant",
      content: "",
      toolCalls: [{ id: "call_1", name: "list_dir", arguments: "{}" }],
    });
    expect(requests[0]).toMatchObject({
      model: "stub",
      temperature: 0,
      messages: [{ role: "user", content: "hi" }],
      tools: [{ type: "function", function: { name: "list_dir" } }],
    });
  });
});
