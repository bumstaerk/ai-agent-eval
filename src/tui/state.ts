import type { AgentEvent } from "../agent.ts";
import type { ToolCall } from "../model/types.ts";
import type { ConfirmRequest } from "../tools/tool.ts";

/** Something that is finished and will not change again. */
export type Item =
  | { id: number; kind: "user"; text: string }
  | { id: number; kind: "text"; text: string }
  | { id: number; kind: "tool"; call: ToolCall; content: string; isError: boolean }
  | { id: number; kind: "error"; text: string };

export interface State {
  /** Finished items. Rendered once with <Static>, never redrawn. */
  done: Item[];
  /** Tool calls the model made that have no result yet. */
  pendingCalls: ToolCall[];
  /** Text and reasoning of the reply that is streaming in now. */
  streamingText: string;
  streamingReasoning: string;
  /** A permission prompt waiting for y/n. */
  confirm: ConfirmRequest | undefined;
  status: "running" | "done" | "failed";
  nextId: number;
}

export type Action =
  | AgentEvent
  | { type: "confirm_request"; request: ConfirmRequest }
  | { type: "confirm_answered" }
  | { type: "finished" }
  | { type: "failed"; message: string };

export function initialState(prompt: string): State {
  return {
    done: [{ id: 0, kind: "user", text: prompt }],
    pendingCalls: [],
    streamingText: "",
    streamingReasoning: "",
    confirm: undefined,
    status: "running",
    nextId: 1,
  };
}

/** Pure function: all TUI logic that can be tested without a terminal lives here. */
export function reduce(state: State, action: Action): State {
  switch (action.type) {
    case "delta":
      return action.delta.kind === "text"
        ? { ...state, streamingText: state.streamingText + action.delta.text }
        : { ...state, streamingReasoning: state.streamingReasoning + action.delta.text };

    case "assistant": {
      // The streamed text is now final: move it to `done` and clear the live area.
      const content = action.message.content.trim();
      const done = content ? [...state.done, { id: state.nextId, kind: "text" as const, text: content }] : state.done;
      return {
        ...state,
        done,
        nextId: content ? state.nextId + 1 : state.nextId,
        pendingCalls: [...state.pendingCalls, ...action.message.toolCalls],
        streamingText: "",
        streamingReasoning: "",
      };
    }

    case "tool_result":
      return {
        ...state,
        pendingCalls: state.pendingCalls.filter((c) => c.id !== action.call.id),
        done: [
          ...state.done,
          { id: state.nextId, kind: "tool", call: action.call, content: action.content, isError: action.isError },
        ],
        nextId: state.nextId + 1,
      };

    case "confirm_request":
      return { ...state, confirm: action.request };
    case "confirm_answered":
      return { ...state, confirm: undefined };
    case "finished":
      return { ...state, status: "done" };
    case "failed":
      return {
        ...state,
        status: "failed",
        done: [...state.done, { id: state.nextId, kind: "error", text: action.message }],
        nextId: state.nextId + 1,
      };
  }
}
