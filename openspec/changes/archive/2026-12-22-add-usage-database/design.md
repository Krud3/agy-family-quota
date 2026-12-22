# Design

## Context

There are no migrations yet. `supabase/` holds the local configuration, `scripts/dev/test.sh` resets the local database and runs pgTAP, and every worktree shares one local Supabase. `.claude/rules/architecture-backend.md` sets the boundaries: the math lives in SQL, row-level security covers every table, and a device only ever calls one function.

What Antigravity gives, from step 0's trials: tokens per model reply split into input, cached and output, and `agy usage --json` with a `remaining_fraction` and a `reset_time` per group and window. When a group is unused, `reset_time` is missing or moves along with the clock.

## Goals / Non-Goals

**Goals:**

- One place for the math, read by the hook through its answer and by the frontend through views.
- Correct results when reports arrive late, twice, or from two members at once.
- A corrected price or a late report fixes past figures without a data migration.

**Non-Goals:**

- Matching Google's own accounting exactly. The split is an estimate by public prices.
- Realtime updates, storage, Edge Functions, and any screen or script for members.
- Turning on Google sign-in or turning off email sign-up in the real project: step 4.

## Decisions

### Files

Each migration is one part of the model, applied in this order:

| File in `supabase/`                      | Holds                                                                                                                                  | Test in `supabase/tests/` |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| `migrations/20261222000100_members.sql`  | schema `private`, `members`, `devices`, account linking, device operations                                                             | `members_test.sql`        |
| `migrations/20261222000200_usage.sql`    | `model_prices` with its prices, `reports`, `usage`, `quota_snapshots`, `quota_weeks`, `report_usage`, `usage_costs`, `unpriced_models` | `usage_test.sql`          |
| `migrations/20261222000300_shares.sql`   | `gifts` table, `week_shares`, `quota_status`                                                                                           | `shares_test.sql`         |
| `migrations/20261222000400_gifts.sql`    | the gift operations                                                                                                                    | `gifts_test.sql`          |
| `migrations/20261222000500_warnings.sql` | `warnings`, `report_usage` replaced to return them                                                                                     | `warnings_test.sql`       |
| `migrations/20261222000600_months.sql`   | the monthly views                                                                                                                      | `months_test.sql`         |
| none                                     | every table has row-level security and no write grants                                                                                 | `access_test.sql`         |

`supabase/seed.sql` holds only test helpers, in a schema `tests`. The CLI loads it on a local `db reset` and leaves it out of `db push`, so the helpers never reach the real project. Tests wrap everything in `begin; ... rollback;` and create their own rows.

Helpers in `tests`:

- `tests.add_account(email text, confirmed boolean default true) returns uuid`, `tests.account_of(name text) returns uuid` and `tests.sign_in_account(account_id uuid)`: accounts with or without a member.
- `tests.add_member(name text) returns uuid`: a member `<name>@example.com` with a confirmed, linked account.
- `tests.sign_in(name text)`: sets role `authenticated` and `request.jwt.claims` for that member. `tests.sign_in_stranger()` does it for an account with no member. `tests.sign_out()` goes back to the role that runs the tests.
- `tests.add_device(name text) returns text`: a device for that member, returning its key.
- `tests.report(key text, usage jsonb default '[]', quota jsonb default null) returns jsonb`: calls `report_usage` with a new `report_id`.

The default grants are revoked, so the seed grants `usage` on `tests` and `execute` on its functions to `anon` and `authenticated`: a test calls them after switching roles. The helpers that write are `security definer`.

### Access

- Tables, views and callable functions are in `public`. Internal functions are in `private`, which the API doesn't expose and where no API role has `usage`: policies and views only need `execute` on the function they call.
- The first migration revokes the default grants with `alter default privileges`, for tables, functions and sequences, from `anon`, `authenticated` and `public`. Each migration then grants exactly what it needs.
- `anon` can execute `report_usage` and nothing else. `authenticated` gets `select` on the views and tables below and `execute` on the member operations.
- Every table has row-level security with one read policy, `private.is_member()`: the account is linked to an active member. There are no write policies or write grants. `reports` and `warnings` have no policy or grant at all.
- `members.email` and `devices.key_hash` are left out of the column grants, so reading them is refused.
- Views use `security_invoker = true`. Functions that write are `security definer` with `set search_path = ''` ([functions](https://supabase.com/docs/guides/database/functions)).
- Refusals raise SQLSTATE `28000` for a bad device key, which the API returns as 403, `42501` for something the member may not do, and `22023` for a value out of range or a state that doesn't allow it.

_Alternative:_ checking the member's email from the token in each policy. Rejected: it exposes the rules to email changes and unconfirmed emails.

### Members and devices

- `members(id, name, email unique whatever its case, user_id unique null, active default true)`. The owner inserts the four rows. A trigger on `auth.users`, after insert or update of `email` and `email_confirmed_at`, sets `user_id` when the confirmed email matches in lower case. A trigger on `members`, before insert or update of `email`, does it from the other side: it links the confirmed account with that email, or none, so the order doesn't matter and correcting an email takes access away from the account linked before. A stranger may still get an account, linked to nobody, and sees nothing.
- `devices(id, member_id, name, key_hash bytea unique, created_at, revoked_at)`.
- `create_device(name text) returns table(device_id uuid, device_key text)`, for the signed-in member. `private.create_device_for(member_id uuid, name text)` does the same for the owner from the SQL editor, since step 3 needs keys before the frontend exists.
- A device name has from 1 to 100 characters, not counting spaces around it, or it's refused with `22023`.
- A key is `afq_` and 32 random bytes in hexadecimal. It is stored as its SHA-256. A slow password hash adds nothing to 256 random bits.
- `revoke_device(device_id uuid)`.

_Alternative:_ an auth hook that rejects unknown emails at sign-up. Rejected for now: it needs setup in the dashboard, and row-level security already gives a stranger nothing.

### Reporting

`report_usage(device_key text, report jsonb) returns jsonb`. The report:

```json
{
  "report_id": "0b9f...",
  "usage": [
    {
      "model": "gemini-4-neon-high",
      "used_at": "2026-12-22T04:20:00Z",
      "input_tokens": 1200,
      "cached_tokens": 18000,
      "output_tokens": 300
    }
  ],
  "quota": {
    "read_at": "2026-12-22T04:20:02Z",
    "limits": [
      {
        "group": "gemini",
        "window": "weekly",
        "remaining": 0.9694,
        "resets_at": "2026-12-29T04:17:18Z"
      }
    ]
  }
}
```

- Groups are `gemini` and `claude_gpt`. Windows are `weekly` and `5h`. The hook translates `agy`'s ids, `gemini-*` and `3p-*`.
- `usage` and `quota` are both optional. At most 50 entries of each, model names up to 100 characters, token counts from 0 to 1,000,000,000.
- `report_id` is a UUID, and times are ISO 8601 with an offset or `Z`. A null field counts as missing, and unknown fields are ignored. Anything else malformed refuses the whole report with `22023`, and nothing is stored.
- `reports(device_id, report_id)` is the primary key that makes a repeated report count once. `usage(device_id, report_id, position, model, used_at, input_tokens, cached_tokens, output_tokens)` refers to it.
- Times later than the server's become the server's.
- The function takes one transaction-level advisory lock for the whole family. Reports are few and short, and it removes the races on weeks, warnings and gifts.

_Alternative:_ one row with both the tokens and the quota, as the vision first said. Rejected: a report can have several models, machines without `agy` have no quota, and the quota changes less often than the use.

### Prices

`model_prices(prefix primary key, quota_group, input, cached, output)`, in USD per million tokens. A model takes the row with the longest prefix that starts its name. Public prices on 2026-12-21, from [Google](https://ai.google.dev/gemini-api/docs/pricing) and [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing), standard tier, with thinking billed as output:

| Prefix              | Group      | Input | Cached | Output |
| ------------------- | ---------- | ----- | ------ | ------ |
| `gemini-4-neon`     | gemini     | 3.00  | 0.15   | 15.00  |
| `gemini-4-carbon`   | gemini     | 4.00  | 0.20   | 20.00  |
| `gemini-helium`     | gemini     | 1.50  | 0.075  | 7.50   |
| `gemini-4-hydrogen` | gemini     | 1.50  | 0.075  | 7.50   |
| `claude-opus-5-5`   | claude_gpt | 4.00  | 0.20   | 20.00  |
| `claude-sonnet-5-5` | claude_gpt | 2.00  | 0.10   | 10.00  |
| `gemini-`           | gemini     | 1.50  | 0.075  | 7.50   |
| `claude-`           | claude_gpt | 2.00  | 0.10   | 10.00  |
| `gpt-`              | claude_gpt | 2.00  | 0.10   | 10.00  |

The last three are fallbacks for models without their own row, set to the cheapest listed price of their group. Effort levels, such as `-high`, have no price of their own.

`usage_costs` is a view that computes each use's group and cost when read, so a corrected price applies to everything already reported. `unpriced_models` lists models no prefix matches.

_Alternative:_ storing the cost with each use. Rejected: the weights are an estimate that will be corrected, and stored costs would need recomputing.

### Weeks

- `quota_snapshots(device_id, read_at, quota_group, quota_window, remaining, resets_at)` has one row per group, window and `read_at`; of two readings at the same moment, the last to arrive stays. A reading equal to the latest one adds no row and moves that row's `read_at` and `device_id` forward: if it were dropped, a different reading from in between that arrives late would pass for the latest. So `read_at` is when a level was last seen, not first. A limit whose `resets_at` isn't after its `read_at` has already reset: it's not stored, so a stale reading can't count for the next week, but it still opens its own week.
- `quota_weeks(id, quota_group, starts_at, ends_at)`. A weekly limit with `remaining` under 1 and a `resets_at` an hour or more away from the `ends_at` of every week of that group opens one, with `starts_at` seven days before. An unused quota opens none, because its reset time isn't fixed yet.
- A moment belongs to the week with the latest `starts_at` that contains it, so a week Google cuts short gives way to the new one without editing it. The current week is the one that contains now.
- Use refers to a week by time, not by a stored id. So use that arrives before the first quota report of its week is counted once that report comes.

### Shares

`week_shares` has one row per group with a current week and active member: `quota_group`, `week_id`, `ends_at`, `member_id`, `name`, `used`, `share`, `given`, `received`, `state`. All are fractions of the weekly limit, so 0.25 is 25%.

- `used` is the member's cost in the week, divided by the group's cost in the week, times 1 minus the last weekly `remaining` read in that week, rounded to 6 decimals. It's 0 while the week has no cost or no reading, since a week can open from a reading taken after its reset. The group's cost includes the use of members who left.
- `share` is 1 divided by the active members, plus `received`, minus `given`.
- `state` is `reached` from 100% of the share, `near` from 80%, and otherwise `ok`. With nothing used it's `ok`.

`quota_status` has the last reading of each group and window: `remaining`, `resets_at`, `read_at`. Past its reset time it gives 1 and null.

### Gifts

`gifts(id, requester_id, giver_id, week_id, points, status, created_at, answered_at)`, with status `pending`, `accepted`, `declined` or `canceled`, and a unique index on pending requests by requester, giver and week. The week already sets the group.

- `request_gift(giver_id uuid, quota_group text, points int) returns uuid`
- `answer_gift(gift_id uuid, accept boolean)`
- `cancel_gift(gift_id uuid)`

Accepting takes the same lock as reports, then checks that `points / 100` fits in the giver's `share - used`.

### Warnings

`warnings(member_id, week_id, kind, report_id null, created_at)`, unique by the first three, with kinds `share_80`, `share_100` and `family_15`. On each report, for the reporting member and each group with a current week:

1. Delete the rows whose condition no longer holds.
2. Insert the ones that hold and aren't there, with this report's id. When 80% and 100% are crossed together, the 80% row is stored without a report id, so it isn't returned.
3. Return the rows with this report's id. A repeated report skips storing and goes straight here, so a lost answer can be asked for again, with the current figures.

The answer: `{"warnings": [{"group": "gemini", "kind": "share_80", "used": 0.21, "share": 0.25}, {"group": "gemini", "kind": "family_15", "remaining": 0.14}]}`. The hook writes the text.

Known limits, accepted because each takes a lost answer or a repeated id, and `week_shares` still shows the state:

- A repeated report doesn't get its warning back once the week has ended, or once the condition ended and another report removed the row.
- If a lost answer carried the 100% warning and a gift then leaves the member between 80% and 100%, the 80% one isn't given.
- If two devices of one member send the same `report_id`, both get the first one's warnings.

### Months

Months follow `America/Bogota`, from `private.family_time_zone()`.

- `month_members`: `month`, `member_id`, `name`, `cost_share`, `points_given`, `points_received`. `month` is the date of its first day. A month appears once it has any use. The family's cost includes the use of members who left, who have no row. A gift counts in the month it was accepted.
- `month_weeks`: `month`, `quota_group`, `weeks`, `weeks_at_limit`, `peak_used`. A week counts in the month it ended, which is when Google cut it short if it did. A week nobody read the quota in isn't counted, since nothing is known about it. `peak_used` is 1 minus the lowest `remaining` read in any of its weeks.
- `month_verdicts`: `month`, `verdict`, for each month with any use or finished week, the current one included. In this order: `not_enough_data` when no group has two finished weeks, `move_up` when a group reached the limit in two or more, `move_down` when no week of either group used more than 20%, and otherwise `stay`.

### Checks in CI

`scripts/check.sh` runs `scripts/dev/test.sh` in its "Test" step instead of `bun run test`, which covers both kinds of tests. GitHub's Ubuntu runners have Docker.

## Risks / Trade-offs

- [A member without the hook, or using a machine without it, reports nothing, so their use is spread over the others] → The family's figure stays right. Step 5 checks every member's machines.
- [Google may weigh tokens differently from its public prices] → Prices are rows the owner can change, and past figures follow.
- [`agy` may leave out `remaining_fraction` when nothing is left] → Step 3 handles it in the hook. The function refuses a limit without `remaining`.
- [Everyone can call `report_usage`] → It does nothing without a valid 256-bit key, and limits the size of what it accepts.
- [A price change moves past months] → Accepted: the monthly summary is informative.
- [CI takes longer, since it starts Supabase] → Accepted. The heavy services are already off in `config.jsonc`.

## Migration Plan

After the merge, the owner, from the main checkout:

1. `bun run supabase link <project-ref>`
2. `bun run supabase db push --remote --dry-run`, to read what would run.
3. `bun run supabase db push --remote`
4. In the SQL editor, inserts the four members and creates the first device keys.

Supabase's GitHub integration stays off, so a merge never changes the real database on its own. Before there is real data, rolling back is resetting the project's schema. Afterwards, a mistake is fixed with a new migration.
