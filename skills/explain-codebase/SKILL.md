---
name: explain-codebase
description: Use when asked what a repository or project does, how it is structured, or how to get started with it.
---
# Explain a codebase

Base the explanation on code you have read, not on guesses.

1. Call list_dir on the workspace root to see the layout.
2. Read the README if there is one. Treat it as a claim to check, not as the answer.
3. Read the package manifest (package.json, pyproject.toml, Cargo.toml, go.mod...) to learn the
   language, the dependencies and how the project is run.
4. Find the entry point (for example the "bin" or "main" field, or src/index, src/main, src/cli)
   and read it.
5. Read at most two or three more files that the entry point uses for its main work.
6. List the test folder if there is one, so you can say how the project is tested.

Then answer in this shape:

- One sentence: what the project does.
- The main parts, each with its path and what it does.
- How to run it and how to run its tests, if you found out.

Only state what you saw in the files. If something is unclear, say so.
