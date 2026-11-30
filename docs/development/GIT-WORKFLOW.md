# Git workflow and parallel sessions

Repository: <https://github.com/mrososs/Amigurumi-Patterns> (single source of truth; do not create another).

## Branches

| Branch                     | Purpose                                                    | Updated by                         |
| -------------------------- | ---------------------------------------------------------- | ---------------------------------- |
| `main`                     | stable release branch                                      | merging `develop` when releasing   |
| `develop`                  | shared integration branch; holds the architecture baseline | reviewed PRs from feature branches |
| `feat/frontend-foundation` | Track A: design system, mobile, admin, mock API            | the frontend session               |
| `feat/cloudflare-backend`  | Track B: Worker, D1, R2, auth, infrastructure              | the backend session                |
| `feat/integration`         | frontends against the real API                             | after both tracks reach `develop`  |

Both feature branches start from **the same baseline commit** on `develop`. Never force-push. Never merge a feature branch into `main` directly.
Commit messages: conventional (`feat:`, `fix:`, `chore:`, `docs:`, `test:`, `contract:`).
Milestones go to `develop` as **draft pull requests**; mark ready when CI is green and the other track has acknowledged any contract change.

## Worktrees

One checkout per active branch, outside the main clone, with no spaces or `&` in the path.

| Role                            | Path                                                  | Branch                     |
| ------------------------------- | ----------------------------------------------------- | -------------------------- |
| Main clone (stays on `develop`) | `D:\projects\Amigurumi Patterns - mobile & Dashboard` | `develop`                  |
| Frontend session                | `D:\projects\amigurumi-wt\frontend`                   | `feat/frontend-foundation` |
| Backend session                 | `D:\projects\amigurumi-wt\backend`                    | `feat/cloudflare-backend`  |
| Integration (later)             | `D:\projects\amigurumi-wt\integration`                | `feat/integration`         |

```powershell
# one-time, from the main clone
git worktree add D:\projects\amigurumi-wt\frontend feat/frontend-foundation
git worktree add D:\projects\amigurumi-wt\backend  feat/cloudflare-backend
git worktree list
```

Each worktree runs its own `pnpm install` (pnpm's content-addressed store makes this cheap). `assets-private/` is git-ignored, so copy it into any worktree that needs the art.

## Staying in sync

```powershell
git fetch origin
git merge origin/develop          # merge, do not rebase shared history
pnpm install                      # regenerates the lockfile if it conflicted
pnpm check
```

A session edits only the paths it owns (RESOURCE-OWNERSHIP.md). Contract files change only through a `contract:` PR into `develop`.
