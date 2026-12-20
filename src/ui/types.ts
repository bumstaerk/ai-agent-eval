import type { AgentEvent, AgentResult } from "../agent.ts";
import type { ConfirmRequest } from "../tools/tool.ts";

/** How a run is shown to the user. Plain stdout and the Ink TUI both implement it. */
export interface Ui {
  onEvent(event: AgentEvent): void;
  confirm(request: ConfirmRequest): Promise<boolean>;
  finish(result: AgentResult): void;
  fail(message: string): void;
  /** Resolves when the UI has finished drawing and the process may exit. */
  closed(): Promise<void>;
}
