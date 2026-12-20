import { render } from "ink-testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../src/tui/app.tsx";
import { TuiStore } from "../../src/tui/store.ts";

const call = { id: "c1", name: "read_file", arguments: '{"path":"README.md"}' };
let unmount: (() => void) | undefined;

afterEach(() => unmount?.());

function setup() {
  const store = new TuiStore("what does this repo do?");
  const ui = render(<App store={store} header="test-model @ http://x" />);
  unmount = ui.unmount;
  // Ink renders asynchronously, so assertions on frames have to wait.
  const shows = (text: string) => vi.waitFor(() => expect(ui.lastFrame()).toContain(text));
  const hides = (text: string) => vi.waitFor(() => expect(ui.lastFrame()).not.toContain(text));
  return { store, ui, shows, hides };
}

describe("App", () => {
  it("shows the header, the prompt and a waiting hint", async () => {
    const { ui, shows } = setup();
    await shows("waiting for model…");
    expect(ui.frames.join("\n")).toContain("test-model @ http://x");
    expect(ui.frames.join("\n")).toContain("› what does this repo do?");
  });

  it("shows reasoning while streaming, then the tool call and its result", async () => {
    const { store, ui, shows, hides } = setup();
    store.dispatch({ type: "delta", delta: { kind: "reasoning", text: "I should read the README." } });
    await shows("thinking: I should read the README.");

    store.dispatch({ type: "assistant", message: { role: "assistant", content: "", toolCalls: [call] } });
    await shows('○ read_file({"path":"README.md"})');
    await hides("thinking:");

    store.dispatch({ type: "tool_result", call, content: "# Demo\nA demo.", isError: false });
    await vi.waitFor(() => expect(ui.frames.join("\n")).toContain("✓ read_file"));
    expect(ui.frames.join("\n")).toContain("# Demo (+1 lines)");
  });

  it("keeps the thinking label when long reasoning is truncated", async () => {
    const { store, shows } = setup();
    store.dispatch({ type: "delta", delta: { kind: "reasoning", text: `${"x ".repeat(200)}latest thought` } });
    await shows("latest thought");
    await shows("thinking: …");
  });

  it("streams the answer text", async () => {
    const { store, shows } = setup();
    store.dispatch({ type: "delta", delta: { kind: "text", text: "It is a " } });
    await shows("It is a");
    store.dispatch({ type: "delta", delta: { kind: "text", text: "demo." } });
    await shows("It is a demo.");
  });

  it("asks for permission and resolves true on y", async () => {
    const { store, ui, shows, hides } = setup();
    const answer = store.confirm({ tool: "run_shell", summary: "git log -3" });
    await shows("Allow run_shell: git log -3? [y/N]");

    ui.stdin.write("y");
    await expect(answer).resolves.toBe(true);
    await hides("Allow run_shell");
  });

  it("treats Enter as no", async () => {
    const { store, ui, shows } = setup();
    const answer = store.confirm({ tool: "run_shell", summary: "ls" });
    await shows("Allow run_shell");
    ui.stdin.write("\r");
    await expect(answer).resolves.toBe(false);
  });

  it("ignores keys when no prompt is open", async () => {
    const { store, ui, shows } = setup();
    await shows("waiting for model…");
    ui.stdin.write("y");
    const answer = store.confirm({ tool: "run_shell", summary: "ls" });
    await shows("Allow run_shell");
    ui.stdin.write("n");
    await expect(answer).resolves.toBe(false);
  });

  it("shows errors", async () => {
    const { store, ui } = setup();
    store.dispatch({ type: "failed", message: "Could not reach http://x" });
    await vi.waitFor(() => expect(ui.frames.join("\n")).toContain("Error: Could not reach http://x"));
  });
});
