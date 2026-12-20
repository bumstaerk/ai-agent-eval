# ai-agent-eval

A terminal coding agent for **local open-weight models**, written in TypeScript, with an eval suite (in progress).

It talks to any OpenAI-compatible endpoint, by default Ollama on `localhost:11434`, so the same agent
runs on a laptop GPU or against hosted open-weight models on OpenRouter.

```console
$ agent "what does this repo do?"
gpt-oss:20b @ http://localhost:11434/v1
→ list_dir({"path":""})
  ✓ .git/ (+13 lines)
→ read_file({"path":"README.md"})
  ✓ # ai-agent-eval (+85 lines)
This repository implements a TypeScript terminal coding agent that can interact with any
OpenAI‑compatible local or hosted model (e.g., Ollama). It runs a conversational loop where
the model can call built‑in tools (`read_file`, `list_dir`, `run_shell`) to inspect or modify
the workspace, then returns a final answer. [...]
```

Real run (plain mode, as when piped): gpt-oss:20b on a laptop with a 4 GB GTX 1650 (mostly CPU
offload), 28 s end to end. In a terminal the same run opens an Ink TUI that streams the model's
reasoning and answer live and asks for permission inline before any shell command.

## Quick start

Requirements: Node 24+, pnpm, and [Ollama](https://ollama.com) (or another OpenAI-compatible server).

```sh
ollama pull gpt-oss:20b
pnpm install
pnpm agent "what does this repo do?"

# or install the `agent` command globally
pnpm build && pnpm link --global
agent "what does this repo do?"
```

Options:

| Flag | Env | Default |
| --- | --- | --- |
| `-m, --model` | `AGENT_MODEL` | `gpt-oss:20b` |
| `--base-url` | `AGENT_BASE_URL` | `http://localhost:11434/v1` |
| `--max-steps` | | `20` |
| `--plain` | | off; plain output is automatic when stdin or stdout is not a terminal |
| | `AGENT_API_KEY` | (none; needed for OpenRouter) |
| | `AGENT_SESSION_DIR` | `$XDG_STATE_HOME/ai-agent-eval/sessions` |

Every run writes a JSONL session log (prompt, reasoning, tool calls, results, answer) and prints its
path at the end. Try `jq . <path>` to see what the model was thinking.

Ollama's default context window is small; set `OLLAMA_CONTEXT_LENGTH=32768` for the server
so tool output and history fit.

## How it works

```
cli.ts ──▶ runAgent() ──▶ ChatModel.complete() ──▶ OpenAICompatibleModel ──▶ /v1/chat/completions (streamed)
  │           │
  │           ├─▶ Tool.execute()  (read_file, list_dir, search, load_skill, run_shell ──▶ Ui.confirm)
  │           │
  │           └─▶ AgentEvent ──┬─▶ SessionLog (JSONL)
  │                            └─▶ Ui: Ink TUI (terminal) or plain (pipes, CI)
```

The loop in [`src/agent.ts`](src/agent.ts) sends the conversation and tool schemas to the model.
If the reply contains tool calls, it runs each one, appends the results, and asks again.
When a reply has no tool calls, that text is the answer.

### Design choices

- **The loop depends on an interface, not the SDK.** `ChatModel` in [`src/model/types.ts`](src/model/types.ts)
  is one method. The OpenAI adapter is ~60 lines; tests use a `ScriptedModel` that replays fixed replies,
  so the loop is tested deterministically and offline.
- **One schema per tool.** Each tool's zod schema generates the JSON Schema the model sees *and* validates
  the arguments it sends back, so they can't drift.
- **Errors are observations.** Small models often call unknown tools, emit broken JSON or use wrong argument
  names. Those become tool results (`Error: ...`) the model can correct, instead of crashing the run.
- **Bounded everything.** A step limit, a shell timeout that kills the whole process group, output truncation
  and no stdin for shell commands, so a confused model can't hang or flood the context.
- **Safe defaults.** File tools are confined to the workspace (symlinks included). Every shell command needs
  a `y` at the prompt; with no terminal attached it is denied.
- **Events, not printing.** The loop emits `AgentEvent`s (streamed deltas, messages, tool results). The
  session log, plain output and the TUI are just subscribers. Plain mode prints only the answer to stdout,
  so `agent "..." > answer.md` works.
- **Streaming in one place.** The adapter always streams; a pure `StreamAccumulator` turns chunks into the
  same message the loop has always used. It handles servers that send tool calls whole (Ollama) and in
  pieces (OpenRouter, vLLM), and reasoning in both `reasoning` and `reasoning_content`.
- **A TUI that is mostly a pure function.** The TUI's logic is a reducer, `(state, event) → state`, tested
  without a terminal. Finished output is printed once with Ink's `<Static>`; only the live part (streaming
  text, pending tool calls, the permission prompt) is redrawn. The prompt resolves the same `confirm`
  callback the tools always used, so the loop and tools did not change.

## Skills

A skill is a folder with a `SKILL.md`: frontmatter with a `name` and a one-line `description`, then
markdown instructions.

```markdown
---
name: explain-codebase
description: Use when asked what a repository or project does, how it is structured, or how to get started with it.
---
# Explain a codebase
1. Call list_dir on the workspace root to see the layout.
...
```

Only names and descriptions go into the system prompt. When a request matches, the model calls
`load_skill` to get the full instructions, so the context stays small however many skills exist.
`load_skill`'s `name` parameter is an enum of the real skill names, so the model can't make one up.

Skills are loaded from `skills/` in this repo (bundled: `explain-codebase`, `commit-message`) and from
`.agent/skills/` in the workspace; a project skill overrides a bundled one with the same name. A broken
`SKILL.md` is skipped with a warning.

## What changed model behaviour

Notes from running both models on this repo. Day 4 turns these into repeatable evals.

| Change | gpt-oss:20b | granite4:3b |
| --- | --- | --- |
| Skills listed at the end of the system prompt | never called `load_skill` | never called `load_skill` |
| Skills listed first, as a required first step | loads `explain-codebase`, follows every step | loads it, but stops after reading the README |
| No search tool, "which file defines `StreamAccumulator`?" | | guessed a path, got "no such file", answered with the guess |
| With `search` | | searches first, answers correctly (4–13 s) |

## Development

```sh
pnpm test        # Vitest, no model needed
pnpm typecheck
pnpm build
```

## Roadmap

- [x] Agent loop with `read_file`, `list_dir`, `run_shell` (with confirmation)
- [x] Ink TUI: streaming, permission prompts, session logs
- [x] Skills: `skills/*/SKILL.md` loaded on demand, plus a `search` tool
- [ ] Evals: fixed tasks with automatic graders, model comparison report, small eval in CI
