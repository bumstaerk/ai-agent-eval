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
      // Reply as a server-sent event stream, with the arguments split like OpenRouter does.
      res.setHeader("content-type", "text/event-stream");
      const deltas = [
        { role: "assistant", content: "", reasoning: "Let me look." },
        { tool_calls: [{ index: 0, id: "call_1", type: "function", function: { name: "list_dir", arguments: '{"pa' } }] },
        { tool_calls: [{ index: 0, function: { arguments: 'th":"."}' } }] },
      ];
      for (const delta of deltas) {
        const chunk = { id: "x", object: "chat.completion.chunk", created: 0, model: "stub", choices: [{ index: 0, delta, finish_reason: null }] };
        res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      }
      res.end("data: [DONE]\n\n");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe("OpenAICompatibleModel", () => {
  it("streams a request and assembles the reply", async () => {
    const model = new OpenAICompatibleModel({ model: "stub", baseURL });
    const deltas: unknown[] = [];
    const reply = await model.complete(
      [{ role: "user", content: "hi" }],
      [{ name: "list_dir", description: "list", parameters: { type: "object" } }],
      (d) => deltas.push(d),
    );

    expect(reply).toEqual({
      role: "assistant",
      content: "",
      toolCalls: [{ id: "call_1", name: "list_dir", arguments: '{"path":"."}' }],
    });
    expect(deltas).toEqual([{ kind: "reasoning", text: "Let me look." }]);
    expect(requests[0]).toMatchObject({
      model: "stub",
      stream: true,
      temperature: 0,
      messages: [{ role: "user", content: "hi" }],
      tools: [{ type: "function", function: { name: "list_dir" } }],
    });
  });
});
