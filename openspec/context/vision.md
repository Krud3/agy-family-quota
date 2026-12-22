# agy-family-quota: vision

What agy-family-quota does and how, as agreed with the owner on 2026-12-21. This is the project's decision log: a new decision is added here with its date and its reason, and a single change's decisions stay in its `design.md`. Each step of the plan becomes an OpenSpec change.

## Purpose

Four people share one Google AI plan, and with it one Google Antigravity quota. This tool shows each of them how much of that quota they use, against a fair share of a quarter each. It is symbolic, not a limit: it never blocks anyone. It warns a member who nears or passes their share, lets one member give part of their share to another, and each month shows who used the most and the least, who gave the most, and whether the plan is the right size.

## What Antigravity gives us

- **The quota is pooled across the family group.** Members of a Google AI Pro or Ultra family group share one Antigravity quota, with no per-member breakdown and no per-member caps. This comes from posts on Google's developer forum, not from Google's docs ([shared quotas](https://discuss.ai.google.dev/t/google-ai-ultra-20x-family-members-appear-to-share-antigravity-quotas-is-this-intended/169488), [shared since a change](https://discuss.ai.google.dev/t/unannounced-unacceptable-change-anti-gravity-quotas-now-shared-across-google-one-family-group/211332), [no per-member controls](https://discuss.ai.google.dev/t/feature-request-family-manager-controls-per-member-quota-allocation-usage-breakdown-google-ai-pro-ultra-google-one/209311)).
- **`agy usage --json` reads the quota without spending tokens**, from `agy` 1.5.22 ([usage](https://antigravity.google/docs/cli/commands/usage/)). Run on 2026-12-21 with `agy` 1.6.1, it reported 0 tokens and two groups, "Gemini Models" and "Claude and GPT models", each with a `weekly` and a `5h` bucket that carry a `remaining_fraction` and a `reset_time`.
- **Only the weekly limit belongs to the plan.** The same output says the 5-hour limit spreads demand across all Antigravity users, while the weekly limit "is tied directly to your individual tier". It also says quota "is consumed proportionally to the cost of the tokens".
- **Hooks run scripts, with no model involved.** They are read from `~/.gemini/config/hooks.json`, by both the CLI and the App. Each gets JSON on stdin with `conversationId`, `transcriptPath` and `modelName`, among other fields ([hooks](https://antigravity.google/docs/hooks/), [settings](https://antigravity.google/docs/settings/)).
- **A hook can show the user a message without sending it to the model**, with an `errorMessage` step. In non-interactive `agy -p` that marks the turn as failed ([hooks](https://antigravity.google/docs/hooks/)).

## Decisions

Agreed with the owner on 2026-12-21:

- **Its own repo, fitting nen.** It follows [nen-harness](https://github.com/Krud3/nen-harness)'s conventions: TypeScript for Bun with no dependencies in its scripts, `/nen:kit`'s setup and OpenSpec on `tdd-orchestrated`. nen doesn't depend on it.
- **Data in Supabase**, the project `agy-family-quota`, on the free plan, in the Americas region. Tables, Postgres functions and views, with no Edge Function.
- **Who used what, by counting tokens.** Each machine counts its own tokens from Antigravity's transcripts and weights them by the model's price. Each member's share of that cost splits what `agy usage` says the family used. Comparing the quota before and after a session was rejected, since it fails when two people work at once.
- **Linux, Windows and macOS.**
- **Four members**, each with a quarter of the weekly limit. The plan has room for five, and the split follows the members in the database, not the plan's size.
- **A frontend in Vite and React, on Vercel**, with Supabase in place of a database inside it: Vercel functions keep no files between instances, and a database in the browser would be one per person ([Vercel functions](https://vercel.com/docs/functions/runtimes)).
- **Warnings** at 80% and 100% of a member's share, and when the family has less than 15% left. Each warning is shown once per crossing, not on every turn. How it's shown depends on step 0's trials: an `errorMessage` in the terminal if a hook can tell it's under `agy -p`, otherwise a desktop notification on each system.

Agreed with the owner while setting up the repo, on 2026-12-21:

- **The tool works with or without nen**, because the owner may be the only member who uses it. The hook, the installer and the frontend never read, call or require anything from nen. Where nen's hooks are present, the installer leaves them alone; where there's no `hooks.json`, it creates one.
- **Three folders:** `web/` for the frontend, `hook/` for the hook and its installer, `supabase/` for the database, so the hook stays free of the frontend's packages.
- **Feature-Sliced Design in the frontend**, because it's a new application and no framework sets its structure. A test checks the imports.
- **No hexagonal architecture in the backend**, because the logic lives in SQL and row-level security, where ports and fakes would protect little. `.claude/rules/architecture-backend.md` holds its rules instead.
- **Biome for linting and formatting**, because one dev dependency covers TypeScript, React and CSS in every folder.
- **Supabase runs locally in Docker**, through `scripts/dev/`, with its CLI as a dev dependency, so migrations and policies are tested before they reach the real project. Step 2 adds the database tests to `scripts/check.sh`.
- **The Vercel plugin for Claude Code waits for step 4**, because nothing deploys before it.
- **OpenSpec's skills stay on the owner's machine**, not in the repo, because nobody else develops it.

## How it works

### The hook

A named group in `~/.gemini/config/hooks.json`, on `Stop`. Each time an agent finishes:

1. It reads the new usage from the transcript at `transcriptPath`, per model.
2. It runs `agy usage --json` for the family's remaining quota.
3. It sends one row to Supabase: the member's device, the time, the model, the tokens and the remaining quota.
4. If the member or the family crossed a threshold, it warns.

The upload and `agy usage` run in a background process, so the agent doesn't wait. No prompt, response, file path or repository name leaves the machine.

### The installer

A Bun script for all three systems. It adds its own group to `hooks.json` and nothing else, keeps a record and a backup the way nen's `apply.ts` does, and can remove its group. The device key is saved outside the repo, in the user's config folder. On the owner's machine it sits next to nen's own hooks without changing them.

### The database

- **members**: the four people, each tied to a Supabase Auth user who signs in with Google.
- **devices**: each machine, with its key stored hashed.
- **usage**: one row per report.
- **gifts**: a member asks another for part of their share for one week, and the other accepts. Proposed unit: percentage points of the weekly limit.
- **prices**: the weight of each model, used to compare tokens across models.

The hook calls a Postgres function that checks the device key and inserts the row: devices never get table access. Row-level security covers every table. Views do the math: each member's share of the week, with gifts given and received, separately for the Gemini group and the Claude and GPT group, and the 5-hour limit as reported, not split.

### The frontend

Google sign-in through Supabase Auth. Three views:

- **This week**: a bar per member, amber near their share and red past it, and the family's remaining quota with its reset time.
- **Gifts**: ask for quota, and accept or turn down a request.
- **This month**: who used the most and the least, who gave and received the most, how many weeks the family hit its limit, and a verdict on the plan: move up, stay, or move down.

## Plan

0. **Trials**, before the design is final:
   - whether a hook can tell it's under `agy -p`, and what an `errorMessage` does there
   - which shell runs a hook's command on Windows and on macOS
   - whether `agy usage --json` gives the same output on all three systems
   - whether the App's and the CLI's transcripts record tokens in the same way
1. **The repo, with `/nen:kit`.**
2. **The database**: tables, row-level security, the device function and the views, with tests.
3. **The hook and its installer.**
4. **The frontend on Vercel.**
5. **A trial with the family**: the owner's WSL first, then one Windows machine and one Mac.

Steps 2 to 4 are one OpenSpec change each, applied with `/nen:orchestrate`.

## Open

- **How members get Bun.** The hook and the installer run on Bun, which a member's machine may not have. Step 3 decides between asking each member to install it and shipping a compiled executable for each system.
- **How a warning is shown**, from step 0.
- **Supabase's GitHub integration** applies the schema on each push, so a merge would change the live database. It's off until step 2 decides.
- **Model weights.** Antigravity doesn't publish what each model costs in quota. A proposal: public API prices as weights, checked against how `remaining_fraction` moves.
- **The plan verdict's thresholds**, for moving up or down.
- **Pausing.** A free Supabase project with little activity for a week may pause ([pausing](https://supabase.com/docs/guides/platform/free-project-pausing)), and is restored from the dashboard.
