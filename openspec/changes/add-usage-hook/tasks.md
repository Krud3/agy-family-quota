# Tasks

## 1. What the hook knows

- [x] 1.1 `config.ts` and `store.ts`: the folder on each system, the saved data, and the local database with its cursors, reports waiting, warnings and last results
  - type: tdd
  - model: opus
  - effort: medium
  - touches: hook/runtime/config.ts, hook/runtime/config.test.ts, hook/runtime/store.ts, hook/runtime/store.test.ts
  - after: —
  - scenarios: warning-display › Already shown; warning-display › Two conversations at once; warning-display › The same answer twice; warning-display › The week ended before the next turn; hook-installation › The file's permissions
- [x] 1.2 `quota.ts`: find `agy`, run it with its limit, and read its answer
  - type: tdd
  - model: sonnet
  - effort: medium
  - touches: hook/runtime/quota.ts, hook/runtime/quota.test.ts
  - after: —
  - scenarios: usage-collection › A machine with agy; usage-collection › A machine without agy; usage-collection › agy fails or takes too long; usage-collection › A limit nobody has used; usage-collection › A limit with nothing left
- [x] 1.3 `print-mode.ts`: whether the agent runs under `agy -p`, on the three systems
  - type: tdd
  - model: sonnet
  - effort: medium
  - touches: hook/runtime/print-mode.ts, hook/runtime/print-mode.test.ts
  - after: —
  - scenarios: warning-display › Print mode; warning-display › The mode can't be told
- [x] 1.4 `hooks-file.ts` and `command.ts`: our group in `hooks.json`, and the command line for each system
  - type: tdd
  - model: sonnet
  - effort: high
  - touches: hook/setup/hooks-file.ts, hook/setup/hooks-file.test.ts, hook/setup/command.ts, hook/setup/command.test.ts
  - after: —
  - scenarios: hook-installation › A file with other hooks; hook-installation › There is no file; hook-installation › A file that isn't valid; hook-installation › The copy; hook-installation › Installing twice; hook-installation › The member had turned it off; hook-installation › A path with spaces; hook-installation › Removing next to other hooks

## 2. Counting and sending

- [x] 2.1 `collect.ts`: the transcripts to read, the replies that are new, and the reports they make
  - type: tdd
  - model: opus
  - effort: high
  - touches: hook/runtime/collect.ts, hook/runtime/collect.test.ts
  - after: 1.1
  - scenarios: usage-collection › Two turns of one conversation; usage-collection › A subagent's conversation; usage-collection › An interrupted session; usage-collection › Two agents finish at once; usage-collection › A conversation goes back; usage-collection › A line still being written; usage-collection › An old conversation goes on; usage-collection › Several replies of a model; usage-collection › Two models; usage-collection › More entries than a report allows
- [x] 2.2 `send.ts`: one report to the database, what each answer means, and the warnings it brings
  - type: tdd
  - model: opus
  - effort: high
  - touches: hook/runtime/send.ts, hook/runtime/send.test.ts
  - after: 1.1
  - scenarios: usage-collection › No connection; usage-collection › The answer got lost; usage-collection › The key is refused; usage-collection › The report is refused as invalid; usage-collection › The server redirects
- [x] 2.3 `warnings.ts`: each warning's text and the message to show
  - type: tdd
  - model: sonnet
  - effort: low
  - touches: hook/runtime/warnings.ts, hook/runtime/warnings.test.ts
  - after: 1.1
  - scenarios: warning-display › Several warnings; warning-display › Near the share; warning-display › Share used up; warning-display › The family is running out

## 3. The hook and its installer

- [x] 3.1 `upload.ts`, `main.ts` and `bundle.ts`: the three commands, the background process and the single file, tested by running them against a local server
  - type: tdd
  - model: opus
  - effort: high
  - touches: hook/runtime/upload.ts, hook/runtime/upload.test.ts, hook/runtime/main.ts, hook/runtime/main.test.ts, hook/setup/bundle.ts, hook/setup/bundle.test.ts
  - after: 1.2, 1.3, 2.1, 2.2, 2.3
  - scenarios: usage-collection › A conversation with private content; usage-collection › A slow connection; usage-collection › Something unexpected; usage-collection › A project with its own Bun settings; warning-display › The next turn; warning-display › A subagent
- [x] 3.2 The installer: `install`, `status` and `remove`
  - type: tdd
  - model: opus
  - effort: high
  - touches: hook/setup/main.ts, hook/setup/main.test.ts, hook/setup/command.ts, hook/setup/command.test.ts, hook/setup/hooks-file.ts, hook/setup/hooks-file.test.ts, hook/runtime/store.ts, hook/runtime/store.test.ts
  - after: 1.4, 3.1
  - scenarios: hook-installation › The first installation; hook-installation › The device key is wrong; hook-installation › No connection; hook-installation › An address without encryption; hook-installation › A secret key by mistake; hook-installation › Updating; hook-installation › The repo is gone; hook-installation › Typing the key; hook-installation › Everything is fine; hook-installation › Reports are waiting; hook-installation › Not installed; hook-installation › The saved data; hook-installation › It wasn't installed

## 4. Finish

- [ ] 4.1 The hook's tests on Windows and macOS in CI
  - type: integration
  - touches: .github/workflows/check.yml
  - after: 3.2
  - verify: the workflow has the `Hook` job on both systems running `bun test hook`; its first run is the pull request's
- [ ] 4.2 The member's guide, the mentions in `AGENTS.md` and `README.md`, and the vision's dated decisions: Bun required for now, one local database, every transcript read
  - type: integration
  - touches: hook/README.md, README.md, AGENTS.md, openspec/context/vision.md
  - after: 3.2
  - verify: the guide's commands run as written against a temporary home; the vision's open question on Bun is settled and names what would reopen it
- [ ] 4.3 End to end on this machine: a real `agy` turn with a subagent and one under `agy -p`, with the hook installed in a temporary folder, enabled only for a temporary project, reporting to the local Supabase
  - type: integration
  - touches: —
  - after: 4.2
  - verify: the local database has the turn's tokens and the quota, equal to the transcript's and to `agy usage`; a forced warning shows once in the next turn and not under `agy -p`; the owner's `~/.gemini/config/hooks.json` is unchanged
- [ ] 4.4 Final verification
  - type: integration
  - touches: —
  - after: 4.1, 4.3
  - verify: `scripts/check.sh` passes
