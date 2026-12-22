# Proposal

## Why

The database can receive usage, but nothing sends it. This is step 3 of `openspec/context/vision.md`: the Antigravity hook that reports each machine's use and shows the warnings, and the installer that puts it there.

For now the owner is the only member, on their own plan, so it is built for their machines first and stays open to the other three.

## What Changes

- A hook on Antigravity's `Stop` counts the new tokens of every conversation, subagents included, reads the quota with `agy usage --json` where there is `agy`, and sends both to `report_usage` in the background.
- What can't be sent waits on the machine and goes with the next report.
- A hook on `PreInvocation` shows, once, the warnings the database answered with.
- An installer adds the hook to `~/.gemini/config/hooks.json`, says how it's doing, and removes it.
- CI runs the hook's tests on Linux, Windows and macOS.
- **Bun is a requirement on each machine.** This settles, for now, the vision's open question on how members get it: a compiled executable waits until someone without Bun joins.

Out of scope: an executable that needs no Bun, the App's own behavior and the trials on real Windows and macOS machines (step 5), and counting use from before the installation.

## Capabilities

### New Capabilities

- `usage-collection`: what a machine counts from Antigravity, what it sends, and what happens when it can't send it.
- `warning-display`: when and how a member sees a warning in Antigravity.
- `hook-installation`: installing, checking, updating and removing the hook on a machine.

### Modified Capabilities

None. `report_usage` and its answer stay as they are.

## Impact

- New folder `hook/`, with no dependencies.
- `.github/workflows/check.yml` gets a second job, on three systems.
- On each machine: one group in `~/.gemini/config/hooks.json`, and one folder in the user's config with the hook, the device key and what waits to be sent.
- `AGENTS.md`, `README.md`, a new `hook/README.md` and the vision.
- No migration. Merging installs nothing and deploys nothing.
