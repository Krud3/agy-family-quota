# agy-family-quota: vision

What agy-family-quota does and how, as agreed with the owner on 2026-12-21. This is the project's decision log: a new decision is added here with its date and its reason, and a single change's decisions stay in its `design.md`. Each step of the plan becomes an OpenSpec change.

## Purpose

Four people share one Google AI plan, and with it one Google Antigravity quota. This tool shows each of them how much of that quota they use, against a fair share of a quarter each. It is symbolic, not a limit: it never blocks anyone. It warns a member who nears or passes their share, lets one member give part of their share to another, and each month shows who used the most and the least, who gave the most, and whether the plan is the right size.

## What Antigravity gives us

- **The quota is pooled across the family group.** Members of a Google AI Pro or Ultra family group share one Antigravity quota, with no per-member breakdown and no per-member caps. This comes from posts on Google's developer forum, not from Google's docs ([shared quotas](https://discuss.ai.google.dev/t/google-ai-ultra-20x-family-members-appear-to-share-antigravity-quotas-is-this-intended/169488), [shared since a change](https://discuss.ai.google.dev/t/unannounced-unacceptable-change-anti-gravity-quotas-now-shared-across-google-one-family-group/211332), [no per-member controls](https://discuss.ai.google.dev/t/feature-request-family-manager-controls-per-member-quota-allocation-usage-breakdown-google-ai-pro-ultra-google-one/209311)).
- **`agy usage --json` reads the quota without spending tokens**, from `agy` 1.5.22 ([usage](https://antigravity.google/docs/cli/commands/usage/)). Run on 2026-12-21 with `agy` 1.6.1, it reported 0 tokens and two groups, "Gemini Models" and "Claude and GPT models", each with a `weekly` and a `5h` bucket that carry a `remaining_fraction` and a `reset_time`. A group nobody has used yet can come without a `reset_time`.
- **Only the weekly limit belongs to the plan.** The same output says the 5-hour limit spreads demand across all Antigravity users, while the weekly limit "is tied directly to your individual tier". It also says quota "is consumed proportionally to the cost of the tokens".
- **Hooks run scripts, with no model involved.** They are read from `~/.gemini/config/hooks.json`, by both the CLI and the App. Each gets JSON on stdin with `conversationId`, `transcriptPath` and `modelName`, among other fields ([hooks](https://antigravity.google/docs/hooks/), [settings](https://antigravity.google/docs/settings/)).
- **A hook can show the user a message without sending it to the model**, with an `errorMessage` step. `SessionStart`, `PreInvocation` and `PostInvocation` can return one, and `Stop` can't ([hooks](https://antigravity.google/docs/hooks/)).
- **A hook's command runs through `sh` on Linux and macOS, and through `cmd.exe` on Windows** ([hooks](https://antigravity.google/docs/hooks/)).

### What the trials showed

Run on 2026-12-21 on the owner's WSL, with `agy` 1.6.1:

- **An `errorMessage` in a normal session** shows as a line starting with `⚠`, before the reply from `PreInvocation` and after it from `PostInvocation`. The model, asked about it afterwards, didn't see it.
- **An `errorMessage` under `agy -p`** makes the command exit with code 3 from `PostInvocation`, though the reply is complete. From `PreInvocation`, in two runs, it changed nothing: exit code 0, and no warning in the output.
- **From `Stop`, it's ignored.**
- **A hook can tell it's under `agy -p`** by its parent process's command line. No field on stdin says it, and having a terminal doesn't tell either, since `agy -p` run in one has it too.
- **The transcript has the tokens.** Each model reply, a `PLANNER_RESPONSE` line, carries `model`, `input_tokens`, `output_tokens` and `cache_read_tokens`, and in the one run compared they matched what `agy -p --output-format json` reported. `input_tokens` leaves out the cached ones: it was lower than `cache_read_tokens` in 1,309 of 1,505 replies on that machine. So each kind of token is counted and weighted on its own. `transcriptPath` points to `transcript_full.jsonl`, not to the `transcript.jsonl` the docs name.
- **A detached process started by the `Stop` hook outlives `agy -p`**, so the upload can run in the background.
- **`agy usage --json` has the same format on Windows**, run on 2026-12-21 on the owner's PC. It used the App's sign-in without asking.
- **The App doesn't bring `agy`.** Installing it on Windows left no `agy` command, and the docs list the CLI as a separate install ([quickstart](https://antigravity.google/docs/cli/)). No documented way to read the quota from the App alone was found.
- **The week isn't a calendar week.** The Gemini group's `reset_time` was seven days after the first message following a full quota, and the group nobody had used had no `reset_time`.

## Decisions

Agreed with the owner on 2026-12-21:

- **Its own repo, fitting nen.** It follows [nen-harness](https://github.com/Krud3/nen-harness)'s conventions: TypeScript for Bun with no dependencies in its scripts, `/nen:kit`'s setup and OpenSpec on `tdd-orchestrated`. nen doesn't depend on it.
- **Data in Supabase**, the project `agy-family-quota`, on the free plan, in the Americas region. Tables, Postgres functions and views, with no Edge Function.
- **Who used what, by counting tokens.** Each machine counts its own tokens from Antigravity's transcripts and weights them by the model's price. Each member's share of that cost splits what `agy usage` says the family used. Comparing the quota before and after a session was rejected, since it fails when two people work at once.
- **Linux, Windows and macOS.**
- **Four members**, each with a quarter of the weekly limit. The plan has room for five, and the split follows the members in the database, not the plan's size.
- **A frontend in Vite and React, on Vercel**, with Supabase in place of a database inside it: Vercel functions keep no files between instances, and a database in the browser would be one per person ([Vercel functions](https://vercel.com/docs/functions/runtimes)).
- **Warnings** at 80% and 100% of a member's share, and when the family has less than 15% left. Each warning is shown once per crossing, not on every turn. It's shown as an `errorMessage` in the terminal, since step 0 showed that a hook can tell it's under `agy -p`, where it stays silent. No desktop notifications.

Agreed with the owner while setting up the repo, on 2026-12-21:

- **The tool works with or without nen**, because the owner may be the only member who uses it. The hook, the installer and the frontend never read, call or require anything from nen. Where nen's hooks are present, the installer leaves them alone; where there's no `hooks.json`, it creates one.
- **Three folders:** `web/` for the frontend, `hook/` for the hook and its installer, `supabase/` for the database, so the hook stays free of the frontend's packages.
- **Feature-Sliced Design in the frontend**, because it's a new application and no framework sets its structure. A test checks the imports.
- **No hexagonal architecture in the backend**, because the logic lives in SQL and row-level security, where ports and fakes would protect little. `.claude/rules/architecture-backend.md` holds its rules instead.
- **Biome for linting and formatting**, because one dev dependency covers TypeScript, React and CSS in every folder.
- **Supabase runs locally in Docker**, through `scripts/dev/`, with its CLI as a dev dependency, so migrations and policies are tested before they reach the real project. Step 2 adds the database tests to `scripts/check.sh`.
- **The Vercel plugin for Claude Code waits for step 4**, because nothing deploys before it.
- **OpenSpec's skills stay on the owner's machine**, not in the repo, because nobody else develops it.

Settled while building the database, on 2026-12-22:

- **Model weights are public API prices**, one row per model prefix, with input, cached and output tokens priced apart. Antigravity doesn't publish what each model costs in quota, and it says the quota is consumed in proportion to the tokens' cost. Costs are computed when read, so a corrected price fixes past figures.
- **The plan's verdict.** Move up when a group reached its limit, 1% or less left, in two or more of the month's weeks. Move down when no week of either group used more than 20%. Otherwise stay. A month where no group has two finished weeks gets no verdict. Two weeks at the limit are a pattern and one can be an exception, and 20% leaves room for a smaller plan.
- **Supabase's GitHub integration stays off.** The owner applies each migration by hand after its merge, with `supabase/README.md`, so a merge never changes the real database on its own.

Settled while building the hook, on 2026-12-22:

- **Each member installs Bun**, for now, because a compiled executable for each system needs a release process, and only the owner uses the tool yet. A member who can't or won't install Bun reopens it: the hook is already one file, which leaves an executable one step away.
- **One local database for the hook's data**, `state.sqlite`, for what was counted, the reports waiting and the warnings, because several agents can finish at once and a report must be neither lost nor counted twice.
- **Every transcript on the machine is read each time**, and only what is new in it is counted, because a subagent has its own conversation, and the docs don't say whether `Stop` fires for it or for a session that is closed abruptly.

Settled while building the page, on 2026-12-22:

- **English and Spanish**, with a switch, because the family speaks Spanish and the repo is in English. The first visit follows the browser's language.
- **A light and a dark look**, with a switch. The first visit follows the device's.
- **Google Antigravity's look**, with its icon in the header and the moving particles of its site, because the owner asked for it. The icon is Google's trademark, so it is a single file, and only signed-in members see it.
- **Each member manages their own devices on the page**, creating and revoking keys, so adding a machine doesn't wait for the owner.
- **Only `main` is deployed.** A preview would run unreviewed code with the family's real data.
- **The Vercel plugin for Claude Code isn't installed**: the owner sets Vercel up by hand, with `supabase/README.md`, and agents never touch that project.
- **No router, data or translation library**: four fixed views, a handful of reads and two languages don't need them.

## How it works

### The hook

A named group in `~/.gemini/config/hooks.json`, on `Stop` and `PreInvocation`. Each time an agent finishes, on `Stop`:

1. It reads the new usage from the transcript at `transcriptPath`, per model.
2. If the machine has `agy`, it runs `agy usage --json` for the family's remaining quota. A machine with only the App reports its tokens without the quota: the quota is shared, so any member's machine with `agy` reports it for everyone.
3. It sends one row to Supabase: the member's device, the time, the model, the tokens and the remaining quota.
4. If the member or the family crossed a threshold, it saves the warning on the machine.

On the next `PreInvocation`, it shows the saved warning once, unless it's under `agy -p`. So a warning appears at the start of the turn after the one that crossed the threshold.

The upload and `agy usage` run in a background process, so the agent doesn't wait. No prompt, response, file path or repository name leaves the machine.

### The installer

A Bun script for all three systems. It adds its own group to `hooks.json` and nothing else, keeps a backup of the file, and can remove its group. The device key is saved outside the repo, in the user's config folder. On the owner's machine it sits next to nen's own hooks without changing them.

### The database

A week is the window that ends at a group's reported `reset_time`, so each group has its own, and it never assumes calendar weeks.

- **members**: the four people, each linked to the Supabase Auth account that confirmed their email.
- **devices**: each machine, with its key stored hashed.
- **reports** and **usage**: which reports arrived, so a repeated one counts once, and one row per model and time of use in each.
- **quota_snapshots** and **quota_weeks**: the quota as last read, and the weeks those readings opened.
- **gifts**: a member asks another for part of their share for one week, in percentage points of the weekly limit, and the other accepts.
- **warnings**: the ones already given, so each is given once per crossing.
- **model_prices**: the weight of each model, used to compare tokens across models.

The hook calls one Postgres function, `report_usage`, which checks the device key, stores the report and answers with the warnings to show: devices never get table access. Row-level security covers every table. Views do the math: each member's share of the week, with gifts given and received, separately for the Gemini group and the Claude and GPT group, the 5-hour limit as reported, not split, and each month's use, gifts, weeks at the limit and verdict.

### The frontend

Google sign-in through Supabase Auth, and nothing of the family until then. In English or Spanish, light or dark. Four views:

- **This week**: a bar per member, amber near their share and red past it, and the family's remaining quota with its reset time.
- **Gifts**: ask for quota, and accept or turn down a request.
- **This month**: who used the most and the least, who gave and received the most, how many weeks the family hit its limit, and a verdict on the plan: move up, stay, or move down.
- **My devices**: the member's own machines, a new one's key, shown once, and revoking one.

## Plan

0. **Trials**, before the design is final:
   - done: whether a hook can tell it's under `agy -p`, and what an `errorMessage` does there
   - done, from the docs: which shell runs a hook's command on Windows and on macOS
   - done on Linux and Windows: whether `agy usage --json` gives the same output. macOS waits for step 5
   - moved to step 5: whether the App's transcripts record tokens the way the CLI's do, and how it shows an `errorMessage`. The docs say it reads the same `hooks.json` and passes hooks the same fields, but don't cover these two
1. **The repo, with `/nen:kit`.**
2. **The database**: tables, row-level security, the device function and the views, with tests.
3. **The hook and its installer.**
4. **The frontend on Vercel.**
5. **A trial with the family**: the owner's WSL first, then one Windows machine and one Mac, with the App on at least one of them.

Steps 2 to 4 are one OpenSpec change each, applied with `/nen:orchestrate`.

## Open

- **How the App shows a warning**, from step 5.
- **Whether the App's forks repeat the replies they inherit**, which would count them twice, from step 5. The CLI's forks have only their own.
- **How close the prices are to Google's own weights**, checked against how `remaining_fraction` moves once there is real use, in step 5.
- **Pausing.** A free Supabase project with little activity for a week may pause ([pausing](https://supabase.com/docs/guides/platform/free-project-pausing)), and is restored from the dashboard.
