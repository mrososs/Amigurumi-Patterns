# CLAUDE.md

Read [`AGENTS.md`](./AGENTS.md) first; it is the shared rulebook for every agent on this repo.

## Claude Code notes

- You are one of two parallel sessions. Check your branch (`git branch --show-current`) and worktree path before editing, and confirm the paths you are about to touch are yours in `docs/integration/RESOURCE-OWNERSHIP.md`.
- On Windows use PowerShell syntax for commands you give the user. The main clone path contains spaces and `&`; prefer the worktree paths (`D:\projects\amigurumi-wt\...`) for running tools.
- Prefer the repo's scripts (`pnpm check`) over ad-hoc commands. Type-aware ESLint is slow on first run; that is expected.
- Keep the progress list current. Report what is verified and what is not (for example "builds and unit-tested" versus "checked on an Android device").
- When unsure whether something is a contract change, treat it as one.
- Commit trailers: follow the attribution the harness requests; never include secrets, personal email addresses or private paths in commit messages or PR text.
- Visual QA uses Playwright against the mock API at the six agreed viewports, in Arabic and English, and screenshots are inspected, not just captured.
