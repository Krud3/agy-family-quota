# The hook

Counts the tokens you use in Antigravity on this machine and reports them to the family's project, with the quota the family has left. Before a turn, it warns you when you near or pass your share, or when the family is running out. It never blocks anything or makes the agent wait.

Only your device, the times, the models, the tokens and the remaining quota leave the machine. Never a prompt, a reply, a file path or a project's name.

## What you need

- **Antigravity**, the CLI (`agy`) or the App. The family's quota is read with `agy`, so a machine with only the App reports its tokens and no quota.
- **[Bun](https://bun.sh/docs/installation)**, which runs the hook.
- **Three things from the family's owner**: the project's address, its publishable key, and a device key for this machine. Each machine has its own key, and Windows and WSL count as two machines. Create it in **Devices**, on the family's page, which shows all three. If you can't get in, the owner can create it with "Create a device key" in [`supabase/README.md`](../supabase/README.md).

## Install

```bash
git clone https://github.com/Krud3/agy-family-quota.git
cd agy-family-quota
bun hook/setup/main.ts install
```

On Windows, use PowerShell or cmd. It asks for the three things and checks them with the project before it changes anything. The device key isn't shown as you type or paste it.

It counts what you use from then on, not what came before. The hook runs from its own folder, so you can move or delete the repo afterwards.

## Check it

```bash
bun hook/setup/main.ts status
```

It says whether the hook can run, when it last sent a report, how many are waiting, and the last error. Reports that can't be sent wait on the machine and go with the next one.

## Update

```bash
git pull
bun hook/setup/main.ts install
```

Press Enter at each question to keep what you had. Do the same if you move Bun or an upgrade deletes the version the hook uses, and after you install `agy` for the first time.

## Turn it off for a while

Set `"enabled": false` in the `agy-family-quota` group of `~/.gemini/config/hooks.json`. Updating keeps it off. What you use meanwhile is counted once you turn it back on.

## Remove it

```bash
bun hook/setup/main.ts remove
```

It takes the hook out of `hooks.json` and deletes its folder, with the device key and any report still waiting. The key goes on working until you revoke it in **Devices**, on the family's page.

## What it puts on your machine

- A group named `agy-family-quota` in `~/.gemini/config/hooks.json`. Other tools' hooks stay as they were. The first change leaves a copy of the file next to it, `hooks.json.agy-family-quota-backup`, which `remove` doesn't delete.
- A folder with the hook, the device key and the reports: `%APPDATA%\agy-family-quota` on Windows, and `~/.config/agy-family-quota` elsewhere, or under `$XDG_CONFIG_HOME` if you set it.
