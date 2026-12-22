---
paths:
  - "hook/**/*.ts"
  - "supabase/**"
trigger: model_decision
description: "The backend's architecture. Apply when reading or changing files that match hook/**/*.ts, supabase/**."
---

# Architecture: logic in Postgres, thin clients

The backend is a Supabase database and a Bun hook that reports to it. There is no server and no Edge Function.

## Parts

- `supabase/migrations/`: the whole schema. Tables, row-level security, functions and views change only through a new migration.
- `supabase/tests/`: pgTAP tests, each inside `begin; ... rollback;`.
- `hook/`: the Antigravity `Stop` hook and its installer. TypeScript for Bun, importing only Bun's and Node's built-in modules.

## Rules

- The math lives in SQL views and functions: each member's share, gifts, and which group a model counts against. The hook and the frontend read results and don't recompute them.
- Row-level security covers every table.
- A device never gets table access. The hook calls one Postgres function, which checks the device key against its stored hash and inserts the row.
- Only the member's device, the time, the model, the tokens and the remaining quota leave the machine. Never a prompt, a response, a file path or a repository name.
- The hook never makes the agent wait: the upload and `agy usage` run in a background process.
- The installer changes only its own group in `hooks.json`, and can remove it.
- The hook and the installer work on a machine without nen: they never read, call or require anything from it, and `hooks.json` may not exist yet.
- `hook/` and `web/` don't import from each other.

No test checks these boundaries as a whole.
