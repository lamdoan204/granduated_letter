# Repository Guidelines

## Task Ownership

For future tasks, Codex delegates implementation to OpenCode; Codex only reviews, tests the UI, and reports. If the result is insufficient, Codex gives OpenCode one retry covering only the failed parts, then rechecks. If it is still insufficient, Codex delegates the failed parts to GPT-6.2 Sol Low, then verifies. No recursive delegation: OpenCode and GPT-6.2 Sol Low do not delegate further.

## Project Structure

The workspace currently has no tracked project layout available. When adding the first project files, create a root `README.md` that explains the project’s purpose and identifies where to find its main files. Keep related files together. If the project uses source code, tests, and assets, document where each belongs and follow that layout when adding files.

## Setup and Verification

When introducing a build, test suite, or local runner, record the prerequisites and exact commands in `README.md`. Include the directory to run them from and any required local configuration. Use the commands documented by the project to verify your changes. For changes without an automated check, describe what you verified manually and what result you expected. For Markdown changes, preview the file and check that relative links resolve.

## Style and Naming

Use descriptive filenames and match the naming, indentation, and formatting of adjacent files. Apply any formatter or linter configured for the files you touch. Keep formatting changes scoped to the contribution so reviewers can see the substantive edits.

## Commits and Pull Requests

Use a short, imperative commit subject that describes the change, such as `Document local setup`. In a pull request, summarize the change and its purpose, list the checks you ran and their results, and link related issues when applicable. Include screenshots when they help reviewers verify a visible change.
