import { Box, Static, Text, useApp, useInput } from "ink";
import { useEffect, useSyncExternalStore } from "react";
import { formatArgs, summarizeResult } from "../format.ts";
import type { Item } from "./state.ts";
import type { TuiStore } from "./store.ts";

export interface AppProps {
  store: TuiStore;
  /** Shown above the conversation, e.g. "gpt-oss:20b @ http://localhost:11434/v1". */
  header: string;
}

export function App({ store, header }: AppProps) {
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const { exit } = useApp();

  useEffect(() => {
    if (state.status !== "running") exit();
  }, [state.status, exit]);

  // Only listen for keys while a prompt is open. Enter or anything else means no: [y/N].
  useInput((input) => store.answer(input.toLowerCase() === "y"), { isActive: state.confirm !== undefined });

  const idle =
    state.status === "running" &&
    !state.streamingText &&
    !state.streamingReasoning &&
    state.pendingCalls.length === 0 &&
    !state.confirm;

  return (
    <>
      <Static items={[{ id: -1, kind: "header" as const, text: header }, ...state.done]}>
        {(item) =>
          item.kind === "header" ? (
            <Text key={item.id} dimColor>
              {item.text}
            </Text>
          ) : (
            <ItemView key={item.id} item={item} />
          )
        }
      </Static>

      {state.streamingReasoning && (
        // One line showing the newest reasoning; long thoughts scroll off to the left.
        // The label is a separate Text so truncation never cuts it off.
        <Box>
          <Box marginRight={1} flexShrink={0}>
            <Text dimColor>thinking:</Text>
          </Box>
          <Text dimColor italic wrap="truncate-start">
            {state.streamingReasoning.replace(/\s+/g, " ")}
          </Text>
        </Box>
      )}
      {state.streamingText && <Text>{state.streamingText}</Text>}

      {state.pendingCalls.map((call) => (
        <Text key={call.id} color="yellow">
          {`○ ${call.name}(${formatArgs(call.arguments)})`}
        </Text>
      ))}

      {state.confirm && (
        <Box borderStyle="round" borderColor="yellow" paddingX={1}>
          <Text>
            Allow <Text bold>{state.confirm.tool}</Text>: <Text color="cyan">{state.confirm.summary}</Text>?{" "}
            <Text dimColor>[y/N]</Text>
          </Text>
        </Box>
      )}

      {idle && <Text dimColor>waiting for model…</Text>}
    </>
  );
}

function ItemView({ item }: { item: Item }) {
  switch (item.kind) {
    case "user":
      return (
        <Box marginY={1}>
          <Text bold color="cyan">{`› ${item.text}`}</Text>
        </Box>
      );
    case "text":
      return (
        <Box marginY={1}>
          <Text>{item.text}</Text>
        </Box>
      );
    case "tool":
      return (
        <Box flexDirection="column">
          <Text color={item.isError ? "red" : "green"}>
            {`${item.isError ? "✗" : "✓"} ${item.call.name}(${formatArgs(item.call.arguments)})`}
          </Text>
          <Text {...(item.isError ? { color: "red" } : { dimColor: true })}>
            {`  ${summarizeResult(item.content)}`}
          </Text>
        </Box>
      );
    case "error":
      return <Text color="red">{`Error: ${item.text}`}</Text>;
  }
}
