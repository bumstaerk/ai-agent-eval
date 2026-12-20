/** First line of a tool result plus how many lines were left out, e.g. "src/ (+9 lines)". */
export function summarizeResult(content: string, maxChars = 100): string {
  const lines = content.split("\n");
  const first = (lines[0] ?? "").slice(0, maxChars);
  return lines.length > 1 ? `${first} (+${lines.length - 1} lines)` : first;
}

/** Compact display of a tool call's arguments, cut to `maxChars`. */
export function formatArgs(args: string, maxChars = 80): string {
  const compact = args.replace(/\s+/g, " ").trim();
  return compact.length > maxChars ? `${compact.slice(0, maxChars - 1)}…` : compact;
}
