# Proposal

## Why

The database splits the family's quota and the hook feeds it, but nobody can see the result without writing SQL. This is step 4 of `openspec/context/vision.md`: the web page.

For now the owner is the only member, so every view also has to make sense for a family of one.

## What Changes

- A page with Google sign-in that only the family's active members can use.
- Four views: the week, with each member's use against their share; gifts, to ask for points and answer requests; the month, with the verdict on the plan; and the member's own devices, to create and revoke their keys without SQL. **My devices is new**: the vision listed three views.
- English and Spanish, and a light and a dark look, each with a switch that is remembered on that device.
- The look the owner approved on 2026-12-22, kept in `mockup.html.txt`: Antigravity's theme and icon, and particles that follow the pointer.
- The configuration to host it on Vercel, and the owner's guide to turn on Google sign-in and deploy.
- The frontend's tests join `scripts/check.sh`, and a sample family lets the page be tried locally without Google.

Out of scope: changing members or prices from the page, notifications, live updates pushed by the server, a custom domain, and any change to the shares' math.

## Capabilities

### New Capabilities

- `web-access`: who gets into the page, how they sign in and out, and what anyone else sees.
- `page-shell`: moving between views, the language, the look, motion, and what shows while data loads or fails.
- `week-view`: the current week of each quota group, per member.
- `gifts-view`: asking for points, and answering or canceling requests, from the page.
- `month-view`: each month's use, gifts, weeks that ran out and verdict.
- `devices-view`: a member's own devices and their keys.

### Modified Capabilities

None. The page reads the views and calls the functions the database already has.

## Impact

- `web/`: the placeholder home page is replaced. New dependencies: `@supabase/supabase-js` and two font packages, and for tests `happy-dom` and Testing Library.
- `scripts/dev/`, `supabase/sample.sql`: the page's tests, the database's types and the sample family.
- `supabase/README.md`, `AGENTS.md`, `README.md` and the vision.
- No migration.
- **Merging deploys nothing until the owner connects Vercel. From then on, every merge to `main` deploys the page.**
- The repo is public and will hold Google's Antigravity icon, a trademark whose usage guidelines couldn't be read. It is one file, used in one place, so it can be swapped out.
