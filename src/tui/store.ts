import type { ConfirmRequest } from "../tools/tool.ts";
import { type Action, initialState, reduce, type State } from "./state.ts";

/**
 * Holds the TUI state outside React, so the agent loop (plain async code) can
 * dispatch into it and React can subscribe with useSyncExternalStore.
 */
export class TuiStore {
  private state: State;
  private readonly listeners = new Set<() => void>();
  private resolveConfirm: ((approved: boolean) => void) | undefined;

  constructor(prompt: string) {
    this.state = initialState(prompt);
  }

  readonly getState = (): State => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly dispatch = (action: Action): void => {
    this.state = reduce(this.state, action);
    for (const listener of this.listeners) listener();
  };

  /**
   * Same signature as ToolContext.confirm: the agent awaits this promise, and
   * the UI resolves it through `answer` when the user presses a key.
   */
  readonly confirm = (request: ConfirmRequest): Promise<boolean> =>
    new Promise((resolve) => {
      this.resolveConfirm = resolve;
      this.dispatch({ type: "confirm_request", request });
    });

  readonly answer = (approved: boolean): void => {
    const resolve = this.resolveConfirm;
    if (!resolve) return;
    this.resolveConfirm = undefined;
    this.dispatch({ type: "confirm_answered" });
    resolve(approved);
  };
}
