# Tasks

Every task with `resources: local-db` runs database tests, which reset the one local Supabase. They run one at a time.

## 1. Members

- [x] 1.1 Members, account linking, devices and their keys, the default grants, and the test helpers in the seed
  - type: tdd
  - model: opus
  - effort: high
  - touches: supabase/migrations/20261222000100_members.sql, supabase/seed.sql, supabase/tests/members_test.sql
  - resources: local-db
  - after: —
  - scenarios: family-members › A member signs in for the first time; family-members › The email is not confirmed; family-members › The email is confirmed later; family-members › The member is added after the account; family-members › The owner corrects an email; family-members › A device name that isn't valid; family-members › Reading emails; family-members › Reading key hashes; family-members › Adding a device; family-members › The key is not stored; family-members › A stranger adds a device; family-members › The owner adds a device for a member; family-members › A member adds a device for someone else; family-members › Revoking someone else's device

## 2. Reports

- [x] 2.1 `report_usage` with its tables, the prices, the costs and the opening of weeks
  - type: tdd
  - model: opus
  - effort: high
  - touches: supabase/migrations/20261222000200_usage.sql, supabase/seed.sql, supabase/tests/usage_test.sql
  - resources: local-db
  - after: 1.1
  - scenarios: usage-reporting › A valid key; usage-reporting › An unknown key; usage-reporting › A revoked device; usage-reporting › A device of a member who left; usage-reporting › Two models in one report; usage-reporting › Negative tokens; usage-reporting › A time in the future; usage-reporting › The same report arrives twice; usage-reporting › A report without the quota; usage-reporting › A report with only the quota; usage-reporting › An older quota arrives late; usage-reporting › A quota read after its reset; usage-reporting › A remaining quota out of range; usage-reporting › Cost of a use; usage-reporting › A new variant of a known model; usage-reporting › An unknown model of a known family; usage-reporting › A model nobody priced; usage-reporting › A price is corrected; family-members › Revoking a device

## 3. Shares and gifts

- [x] 3.1 The `gifts` table and the `week_shares` and `quota_status` views
  - type: tdd
  - model: opus
  - effort: medium
  - touches: supabase/migrations/20261222000300_shares.sql, supabase/tests/shares_test.sql
  - resources: local-db
  - after: 2.1
  - scenarios: weekly-shares › A week starts; weekly-shares › An unused quota; weekly-shares › Small differences in the reset time; weekly-shares › Google resets early; weekly-shares › The groups reset at different times; weekly-shares › Two members used the group; weekly-shares › A member who used nothing; weekly-shares › Use from the week before; weekly-shares › Use reported after the fact; weekly-shares › The quota is used but nobody reported tokens; weekly-shares › Four members and no gifts; weekly-shares › With an accepted gift; weekly-shares › Near the share; weekly-shares › At the share; weekly-shares › Below both; weekly-shares › The 5-hour limit; weekly-shares › The reset time has passed; family-members › A member reads the family's use; family-members › Use reported before revoking

- [x] 3.2 Asking for, answering and canceling gifts
  - type: tdd
  - model: opus
  - effort: medium
  - touches: supabase/migrations/20261222000400_gifts.sql, supabase/tests/gifts_test.sql
  - resources: local-db
  - after: 3.1
  - scenarios: quota-gifts › A request; quota-gifts › Asking oneself; quota-gifts › Points out of range; quota-gifts › No current week; quota-gifts › A repeated request; quota-gifts › Accepting; quota-gifts › Declining; quota-gifts › Someone else answers; quota-gifts › Answering twice; quota-gifts › The week is over; quota-gifts › More than what is left; quota-gifts › Two gifts that don't both fit; quota-gifts › Canceling; quota-gifts › Canceling an accepted gift

## 4. Warnings and months

- [x] 4.1 Warnings in the answer to a report
  - type: tdd
  - model: opus
  - effort: medium
  - touches: supabase/migrations/20261222000500_warnings.sql, supabase/tests/warnings_test.sql
  - resources: local-db
  - after: 3.2
  - scenarios: usage-warnings › Crossing 80%; usage-warnings › Crossing both at once; usage-warnings › Below 80%; usage-warnings › The family is running out; usage-warnings › Another member reports afterwards; usage-warnings › Still above the threshold; usage-warnings › From another device; usage-warnings › Crossing again after a gift; usage-warnings › A new week; usage-warnings › The answer got lost; usage-warnings › Figures of a share warning

- [x] 4.2 The monthly views and the verdict on the plan
  - type: tdd
  - model: sonnet
  - effort: medium
  - touches: supabase/migrations/20261222000600_months.sql, supabase/tests/months_test.sql
  - resources: local-db
  - after: 4.1
  - scenarios: monthly-summary › Who used the most; monthly-summary › The edge of a month; monthly-summary › Points given and received; monthly-summary › Requests that weren't accepted; monthly-summary › A week that reached the limit; monthly-summary › A week still running; monthly-summary › The plan is too small; monthly-summary › The plan is too big; monthly-summary › The plan fits; monthly-summary › Too few weeks

- [x] 4.3 Access across every table and view: row-level security everywhere, no write grants, and `anon` limited to `report_usage`
  - type: test
  - model: opus
  - effort: medium
  - touches: supabase/tests/access_test.sql
  - resources: local-db
  - after: 4.2
  - scenarios: family-members › A stranger signs in; family-members › A request without signing in; family-members › A member who left; family-members › A member writes directly to a table

## 5. Checks and docs

- [x] 5.1 Run the database tests in `scripts/check.sh`
  - type: integration
  - touches: scripts/check.sh
  - after: —
  - verify: `grep -n 'step "Test"' scripts/check.*` shows the step calling `scripts/dev/test.sh` with no arguments, and `bash -n` accepts the file

- [x] 5.2 Setup guide for the owner: applying the migrations, adding the members, creating and revoking device keys, changing a price
  - type: integration
  - touches: supabase/README.md, AGENTS.md
  - after: 4.2
  - verify: `supabase/README.md` has the exact commands of the design's Migration Plan and the SQL for each task, with no real email, key or project reference, and `AGENTS.md` names `--remote` as the flag that reaches the real project

- [x] 5.3 Bring the decision log up to date
  - type: integration
  - touches: openspec/context/vision.md
  - after: 4.2
  - verify: "The database" describes the tables of the design. The model weights, the plan verdict's thresholds and Supabase's GitHub integration move from "Open" to dated decisions with their reasons

- [x] 5.4 Final verification
  - type: integration
  - touches: —
  - after: 4.3, 5.1, 5.2, 5.3
  - verify: `scripts/check.sh` passes, with the database tests in its output
