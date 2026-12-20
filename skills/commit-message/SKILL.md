---
name: commit-message
description: Use when asked to write or suggest a git commit message for the current changes.
---
# Write a commit message

1. Run `git diff --staged` with run_shell. If it prints nothing, run `git diff` instead and say
   that the changes are not staged yet.
2. If there are no changes at all, say so and stop.
3. Read enough of the diff to understand what changed and why. If the diff alone does not show
   the reason, read the changed files.

Write the message like this:

- A subject line in the imperative mood ("Add", "Fix", "Remove"), at most 72 characters,
  with no full stop at the end.
- A blank line.
- A short body explaining why the change was made and anything a reviewer should know.
  Leave out what the diff already shows line by line.

Reply with only the commit message. Do not run git commit yourself.
