# Proposal

## Why

The hook needs somewhere to report usage and the frontend needs something to read, and both depend on the same math: who used how much of a shared weekly quota that Google only reports as one number for the whole family. Building the database first settles that math, with tests, before either of them exists.

## What Changes

- The four members, each recognized when they sign in with Google, and their devices, each with a key that is shown once and stored hashed.
- One function devices call to report tokens and, when the machine has `agy`, the family's remaining quota. Devices get no table access.
- A price list that makes tokens comparable across models.
- The current week per quota group: what each member used, their share, and the family's remaining quota.
- Gifts: asking another member for part of their share, and accepting, declining or canceling.
- Warnings at 80% and 100% of a member's share and under 15% of the family's quota, each given once per crossing.
- A monthly summary with a verdict on the size of the plan.
- Database tests in `scripts/check.sh`, so CI runs them.

Not in this change: the hook and its installer (step 3), the frontend and Google sign-in's setup (step 4).

## Capabilities

### New Capabilities

- `family-members`: who belongs to the family, what they can see, and the devices that report for them
- `usage-reporting`: how a device reports tokens and the remaining quota, and how tokens of different models are compared
- `weekly-shares`: the current week of each quota group, each member's share and use, and the quota as reported
- `quota-gifts`: asking for and giving part of a weekly share
- `usage-warnings`: which warnings a report returns, and when they repeat
- `monthly-summary`: each month's use per member, gifts, weeks at the limit and the verdict on the plan

### Modified Capabilities

None.

## Impact

- `supabase/`: the first migrations, the first pgTAP tests, a local seed with test helpers, and a setup guide.
- `scripts/check.sh` and CI: they now start a local Supabase in Docker, so both take longer.
- The real Supabase project doesn't change until the owner applies the migrations after the merge.
