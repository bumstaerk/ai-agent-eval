import { render } from "ink";
import type { Ui } from "../ui/types.ts";
import { App } from "./app.tsx";
import { TuiStore } from "./store.ts";

/**
 * Start the Ink TUI. `onInterrupt` is called if the user quits (Ctrl+C) while the
 * agent is still running, because a pending model request would keep the process alive.
 */
export function mountTui(prompt: string, header: string, onInterrupt: () => void): Ui {
  const store = new TuiStore(prompt);
  const app = render(<App store={store} header={header} />);
  const exited = app.waitUntilExit().then(() => {
    if (store.getState().status === "running") onInterrupt();
  });

  return {
    onEvent: store.dispatch,
    confirm: store.confirm,
    finish(result) {
      store.dispatch(
        result.stopReason === "max_steps"
          ? { type: "failed", message: `Stopped after ${result.steps} steps without a final answer.` }
          : { type: "finished" },
      );
    },
    fail: (message) => store.dispatch({ type: "failed", message }),
    closed: () => exited,
  };
}
