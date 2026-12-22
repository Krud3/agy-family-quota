# Design

## Context

See `proposal.md` for why, and `.claude/rules/architecture-backend.md` for the rules `hook/` follows: only Bun's and Node's built-in modules, nothing from nen, no import from `web/`, no share math, and nothing private leaving the machine.

Facts this design rests on, checked on 2026-12-22 with `agy` 1.6.1 and Bun 1.4.2 on the owner's WSL, unless a source is given:

- **The hook's input** has `conversationId` and `transcriptPath`, and `rootConversationId` from CLI 1.5.22 and App 2.38.0 ([hooks](https://antigravity.google/docs/hooks/)).
- **Transcripts** are at `<app data>/brain/<conversation id>/.system_generated/logs/transcript_full.jsonl`. In 129 of them, each `PLANNER_RESPONSE` line had `step_index`, `created_at` (UTC, whole seconds), `model`, `input_tokens`, `cache_read_tokens` and `output_tokens`; every file ended in a newline; `step_index` only grew, with a few gaps; and no two replies of a file shared a second.
- **A subagent has its own conversation folder**: 45 of the 129 had no user input and named the conversation that launched them. The docs don't say whether `Stop` fires for them, so nothing here depends on it.
- **The whole hook, tried with real `agy` 1.6.2 turns** against the local database: the tokens of a turn and its subagent, and the quota, arrived equal to the transcripts and to `agy usage`. A waiting warning stayed silent under `agy -p`, showed once in the next normal session, and not in the turn after.
- **A fork's transcript has only its own replies**, not the inherited ones: tried with `/fork` in `agy` 1.6.2.
- **`hooks.json`** maps a group's name to an object with an optional `enabled` and a list of handlers per event. `Stop` and `PreInvocation` take the handlers directly, with no `matcher`. A handler has `type`, `command` and `timeout`, in seconds. A failing user hook is logged and ignored. The command runs through `sh`, or `cmd.exe` on Windows (same page).
- **`agy usage --json`** gives `command.data.groups[].buckets[]`, each with `id` (`gemini-weekly`, `gemini-5h`, `3p-weekly`, `3p-5h`), `window` (`weekly`, `5h`), `remaining_fraction` and an optional `reset_time`.
- **Bun reads `bunfig.toml` and `.env` from the folder it starts in**, and a `preload` there runs its code. `--config=<file>` and `--no-env-file` stop both.
- **A process started with `node:child_process`'s `detached: true` and `unref()`** gets its own session and outlives its parent. `bun:sqlite` kept 200 increments from 4 processes at once, with immediate transactions and `busy_timeout`.
- **Publishable keys aren't JWTs**: they go in the `apikey` header, not in `Authorization` ([API keys](https://supabase.com/docs/guides/getting-started/api-keys)).

## Goals / Non-Goals

**Goals:** a hook that can't break or slow a session, that loses no use to a dropped connection or a crash, and that is tested on the three systems.

**Non-Goals:** exact quota attribution, use from before the installation, updating itself, and running without Bun.

## Decisions

### Files

```
hook/
  README.md            the member's guide: requirements, install, status, update, remove
  runtime/             what runs inside Antigravity
    main.ts            entry: stop | before-turn | upload
    config.ts          reads and writes config.json; the folder's paths
    store.ts           the local database: cursors, reports waiting, warnings, last results
    collect.ts         transcripts to usage entries
    quota.ts           runs agy and reads its answer
    send.ts            one report to report_usage, and what its answer means
    upload.ts          the background work, in order
    print-mode.ts      whether the agent runs under agy -p
    warnings.ts        a warning's text, and which to show
  setup/
    main.ts            install | status | remove
    hooks-file.ts      our group in hooks.json
    command.ts         the command line for each system
    bundle.ts          builds hook.js
```

Each module has its test next to it, `<name>.test.ts`. Functions take folders, the clock, the environment and the platform as arguments, so tests use temporary folders and never the member's real `~/.gemini` or config.

### On the member's machine

One folder: `%APPDATA%\agy-family-quota` on Windows, and `$XDG_CONFIG_HOME/agy-family-quota` or `~/.config/agy-family-quota` elsewhere. It is created with mode 700.

- `config.json`, mode 600: `{ "url", "publishable_key", "device_key", "agy_path" }`
- `hook.js`: the runtime in one file, built by the installer with `Bun.build` (`target: "bun"`), written to a temporary name and renamed
- `bunfig.toml`: empty
- `state.sqlite`

The runtime finds the folder from its own location. A copy, and not the repo's files, because the repo may be on another branch, moved or deleted. It also leaves a compiled executable one step away.

### The commands

POSIX: `'<bun>' --config='<folder>/bunfig.toml' --no-env-file '<folder>/hook.js' stop`, each path in single quotes, a quote inside written `'\''`.

Windows: `call "<bun>" --config="<folder>\bunfig.toml" --no-env-file "<folder>\hook.js" stop`. It starts with `call` because `cmd /c` drops the first and last quote of a line that starts with one. `call` reads the line twice, which changes `%` and `^`, so a path with either is refused.

`<bun>` is `process.execPath`, since an app opened from the desktop may not have Bun in its `PATH`. The group:

```json
{
  "agy-family-quota": {
    "Stop": [{ "type": "command", "command": "… stop", "timeout": 10 }],
    "PreInvocation": [
      { "type": "command", "command": "… before-turn", "timeout": 10 }
    ]
  }
}
```

### `stop`

Reads stdin, starts `upload <transcriptPath> <conversationId>` detached (`stdio: "ignore"`, `windowsHide: true`, `cwd` the hook's folder), and prints `{"decision":"stop"}`: any value but `continue` lets the agent stop. Any error ends in the same answer and exit code 0.

### `upload`

1. Wait 2 seconds, so the last line is written.
2. List the transcripts. The folder that holds every conversation is the part of `transcriptPath` before the `<conversationId>` segment. If the segment isn't there, only `transcriptPath` is read. Reading them all covers subagents, sessions that were closed abruptly, and the App, which has its own folder.
3. Leave when no transcript's size differs from its cursor's and no report waits.
4. Read the quota.
5. In one immediate transaction: read what changed, move the cursors, and save the reports with a random UUID each. The quota goes in the last one. A crash leaves either everything or nothing done.
6. Send the waiting reports, oldest first.

**Cursor.** Per transcript: its size when read, and the `created_at` and `step_index` of the last reply counted. The replies after that one in the file are new, whatever their time, since a clock can be corrected backwards. If it isn't in the file, the conversation was rewound past it, and a reply is new when its `(created_at, step_index)` is greater. A transcript with no cursor counts replies from the installation time, saved once and kept by later installations. Without a cursor, a file last modified before that time isn't opened. Only text up to the last newline is read. A line that isn't valid JSON, or a reply without its fields, is skipped.

**Entries.** One per model and UTC hour, with the sums and the last `created_at` as `used_at`. `input_tokens` goes as is, `cache_read_tokens` as `cached_tokens`: the transcript already leaves the cached ones out of the input.

**A report**, as `report_usage` takes it:

```json
{
  "report_id": "6f0c…",
  "usage": [
    {
      "model": "gemini-4-hydrogen-low",
      "used_at": "2026-12-22T04:19:12Z",
      "input_tokens": 18721,
      "cached_tokens": 0,
      "output_tokens": 210
    }
  ],
  "quota": {
    "read_at": "2026-12-22T04:19:15.120Z",
    "limits": [
      {
        "group": "gemini",
        "window": "weekly",
        "remaining": 0.998,
        "resets_at": "2026-12-29T04:17:18Z"
      }
    ]
  }
}
```

### The quota

`agy` is looked up in `PATH`, then at `agy_path`, which the installer saved. It runs `agy usage --json` with `cwd` the hook's folder and is killed after 20 seconds.

Group: an `id` starting with `gemini-` is `gemini`, one starting with `3p-` is `claude_gpt`, any other is left out. Without `remaining_fraction`, a bucket counts as 0 only if it has a `reset_time` and no other field starting with `remaining`: the output leaves out empty fields, so a 0 may be missing. This is an assumption, since no used-up limit has been seen. Any other bucket without it is left out. With no limits left, the report has no `quota`.

### Sending

`POST <url>/rest/v1/rpc/report_usage` with `apikey: <publishable key>` and the body `{ "device_key", "report" }`, a 15-second limit, and `redirect: "error"`.

| Answer                                 | The report                      | Goes on |
| -------------------------------------- | ------------------------------- | ------- |
| 2xx with a `warnings` list             | deleted, and its warnings saved | yes     |
| an error whose body has `code` `22023` | set aside as refused            | yes     |
| `code` `28000`, the key                | waits                           | no      |
| anything else, or no answer            | waits                           | no      |

A 2xx without the list isn't the database's, such as a Wi-Fi login page, and sending a report again is harmless.

Deleting the report and saving its warnings is one transaction, and the warnings are saved only by the process that deleted it. So two processes sending the same report save them once. The last success and the last error, as a short text of ours without the server's body, are kept for `status`.

### `before-turn`

It runs before every model call, so it leaves at once with `{}` when no warning waits. Otherwise:

1. A `rootConversationId` that isn't empty and differs from `conversationId` is a subagent: `{}`.
2. Under `agy -p`: `{}`.
3. In one immediate transaction, take the waiting warnings out, drop the expired ones and print the rest: a print that fails undoes it, so a warning nobody could read keeps waiting. They go as one step, the texts joined by a space, each after the first with a capital, and the `agy-family-quota: ` prefix only once:

```json
{
  "injectSteps": [{ "errorMessage": { "userMessage": "agy-family-quota: …" } }]
}
```

**Expiry.** `report_usage` doesn't say when the week ends. The hook saves each group's weekly `reset_time` when it reads the quota. A warning expires then, or 7 days after it arrived when the machine never read one.

**Print mode.** From the hook's parent up, at most 6 processes, the first whose executable is `agy` decides: print mode if one of its arguments is `-p`, `--p`, `-print`, `--print`, `-prompt` or `--prompt`, alone or followed by `=`. Linux reads `/proc/<pid>/cmdline` and `stat`; macOS runs `ps -ww -o ppid= -o command= -p <pid>`; Windows asks PowerShell for `Win32_Process` once. It has 5 seconds, and not finding out means showing the warning. It only runs when a warning waits, because on Windows it is slow.

### The texts

As the specs show, in English like the rest of the project. The figures come from the answer, and the hook only turns them into percentages: `Math.floor(value * 100 + 1e-6)`, since `0.29 * 100` is `28.999…`. Group names: `Gemini`, `Claude and GPT`.

### The installer

`bun hook/setup/main.ts install | status | remove`.

- **install** asks for the address, the publishable key and the device key, one per line on the terminal, and without echo for the device key. An empty answer keeps the saved one. Never as arguments, which end up in the shell's history. Input that isn't a terminal is read line by line, for tests.
- The address must be `https://`, or `http://` to `127.0.0.1` or `localhost`. A key starting with `sb_secret_`, or a JWT whose `role` is `service_role`, is refused before anything is sent.
- The check is a report with only a `report_id`: `report_usage` accepts it and stores no use.
- Order: read and check `hooks.json`, ask, check with the database, write the folder, write `hooks.json` last.
- **hooks.json**: written with 2 spaces to a temporary file in the same folder and renamed, through `realpath` when it's a link. The first change to an existing file leaves `hooks.json.agy-family-quota-backup`, byte for byte. A file that isn't valid UTF-8 counts as not valid. Our group is known by its name, so no other record is needed. A group's `enabled` is kept.
- The check isn't a send: its warnings are kept, it clears the last error, and `status` doesn't show it as a report.
- On Windows, input that isn't a terminal while `MSYSTEM` is set is refused: Git Bash can show the key as it's typed.
- **status** also reads the group's commands, and says the hook can't work when one is missing, when its Bun no longer exists, or when they run from another folder.
- **remove** takes the group out first, then deletes the folder, trying for 30 seconds, since an upload may be using it. Behind a link it deletes only our files. If the hook was installed in another folder, it names it and ends with an error. A `hooks.json` left empty stays as `{}`. It reminds the member that the key works until it is revoked, with `supabase/README.md`.

### CI

A second job in `check.yml`, `Hook (<system>)`, on `windows-latest` and `macos-latest`, runs `bun test hook`. Linux is covered by `Check`. The tests include running the installed command through the system's own shell, from a folder with a space in its path.

## Risks / Trade-offs

- [The transcript isn't a documented format, and an update may change it] → What isn't recognized is skipped, the session goes on, and `status` shows when it last sent something. The figures would stop, not go wrong.
- [`agy` may quote the command its own way on Windows] → CI only shows that `cmd.exe` accepts it. The real check is on the owner's Windows, in step 5.
- [The `-p` check depends on `agy` being an ancestor, and a shared `agy` server may not have the flag] → The warning is then shown during a print run, where `PreInvocation`'s message changed nothing in the trials. The cost is one warning nobody saw.
- [`agy usage` could itself run the hook] → It runs with `AGY_FAMILY_QUOTA_UPLOAD=1` in its environment, and `stop` starts no upload when it is set.
- [A clock corrected backwards and then a rewind past the last counted reply can count a reply twice or miss one] → Accepted: it takes both in one conversation, and avoiding it means saving every reply counted.
- [The App's forks may copy the inherited replies, which would count them twice] → Checked in step 5, on a machine with the App.
- [Two installations, such as WSL and Windows, are two devices] → Each has its key and its own data, and each counts only its own transcripts.
- [Use after the last `Stop` is unknown until the next one] → It is counted the next time an agent finishes.
- [Something running as the member can read the key] → With it, it could only send false usage. The owner revokes it.

## Migration Plan

Merging installs nothing. Afterwards the owner creates a device key with `supabase/README.md` and runs the installer from the main checkout. `remove` undoes it.
