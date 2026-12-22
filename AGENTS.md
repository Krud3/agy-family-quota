# agy-family-quota

Shows four people who share one Google AI plan how much of its Antigravity quota each one uses, against a fair share. It informs and never blocks anyone. Vision, decisions and roadmap: `openspec/context/vision.md`.

## Structure

- `web/`: the Vite and React frontend, a Bun workspace with its own `package.json`
- `hook/`: the Antigravity hook and its installer, with no dependencies. `hook/README.md` is the member's guide
- `supabase/`: the local configuration, the migrations, the pgTAP tests, and the owner's guide to the real project and to publishing the page
- `tests/`: checks on the whole repo, such as the frontend's import rule and raw colors

## Commands

```bash
bun install
scripts/check.sh              # what CI runs: lint, typecheck, build and tests
bun run format                # fix formatting and lint
bun run dev                   # the frontend, against the local Supabase
scripts/dev/up.sh             # start the local Supabase and apply pending migrations, from the main checkout
scripts/dev/sample.sh         # load a made-up family into an empty local database
scripts/dev/types.sh          # write the database's types for the frontend, after a migration
scripts/dev/test.sh [path...] # the tests named, or all of them, TypeScript and database
scripts/dev/clean.sh [--all]  # with --all, rebuild the local database from the migrations
```

With the sample loaded, `/?as=ana@example.com` in the local frontend signs in as Ana, and the same with Bruno, Carla and Diego.

Run the frontend's tests with `scripts/dev/test.sh`, or `bun test` inside `web/`: a bare `bun test` at the root doesn't load their DOM.

The database scripts need Docker. Every worktree shares one local Supabase, and each database test run resets it to its own worktree's migrations: run database tests one at a time, never from two worktrees at once. TypeScript tests can run side by side. The stack's ports are 553xx, so it can run next to a project on Supabase's default 543xx.

Never run the Supabase CLI against the real project: the owner does, with `supabase/README.md`. `--remote` is the flag that reaches it, on any command, and `link` and `login` connect to it.

After a fresh clone, run `git config core.hooksPath .githooks` once, so the gitleaks pre-commit hook runs.

## How work is done

- Backlog: OpenSpec is the backlog.
- Decisions: `openspec/context/vision.md`. A single change's decisions stay in its `design.md`.
- Changes go through OpenSpec, with the ceremony the stakes call for. A bug fix is a change like any other: its delta modifies the requirement, with a scenario for the bug. A change to no behavior the specs describe, such as a refactor, CI, tooling or docs, can set `skip_specs: true` in its `.openspec.yaml` and have no specs. A fix too small to need agreement, such as a typo, can skip OpenSpec: the developer decides.
- Every change, in OpenSpec or not, is made in its own worktree under `.claude/worktrees/`, on a branch from its base, passes `scripts/check.sh`, and reaches the base through a pull request whose CI passes. The base is the default branch, unless the proposal names another in a `Base:` line.
