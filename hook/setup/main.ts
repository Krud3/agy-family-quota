import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { realpath, rm, rmdir, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, relative } from "node:path";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import {
  type Config,
  configFolder,
  folderPaths,
  type Machine,
  readConfig,
  writeConfig,
} from "../runtime/config.ts";
import { type Answer, type Project, sendReport } from "../runtime/send.ts";
import { openStore, type Status, type Store } from "../runtime/store.ts";
import { bundleHook } from "./bundle.ts";
import { hookCommand, readHookCommand } from "./command.ts";
import {
  type HookGroup,
  readHookGroup,
  removeHookGroup,
  writeHookGroup,
} from "./hooks-file.ts";

const USAGE = "Usage: bun hook/setup/main.ts install | status | remove";
const NOT_INSTALLED = "The hook isn't installed on this machine.";
const UNENCRYPTED_HOSTS = ["127.0.0.1", "localhost"];
const DELETE_LIMIT_MS = 30_000;
const DELETE_RETRY_MS = 250;

export type System = Machine & {
  bunPath: string;
  now: () => Date;
  input: NodeJS.ReadableStream & { isTTY?: boolean };
  print: (text: string) => void;
  printError: (text: string) => void;
  deleteLimitMs?: number;
};

type Question = {
  text: string;
  saved: string | undefined;
  isHidden?: boolean;
  check: (answer: string) => string;
};

type SavedReports =
  | { state: "missing" }
  | { state: "unreadable"; reason: string }
  | { state: "ready"; installedAt: Date; status: Status };

/** Runs one command and returns its exit code. It never throws. */
export async function main(args: string[], system: System): Promise<number> {
  const command = args.length === 1 ? args[0] : undefined;
  try {
    switch (command) {
      case "install":
        await install(system);
        return 0;
      case "status":
        await showStatus(system);
        return 0;
      case "remove":
        await remove(system);
        return 0;
      default:
        system.printError(`${USAGE}\n`);
        return 2;
    }
  } catch (error) {
    system.printError(`${reasonOf(error)}\n`);
    return 1;
  }
}

async function install(system: System): Promise<void> {
  const { print, now } = system;
  const folder = configFolder(system);
  const hooks = hooksPath(system);
  const { group, commands, project, warnings, agyPath } = await prepare(
    system,
    folder,
    hooks,
  ).catch((error: unknown) => {
    throw new Error(`${reasonOf(error)}\nNothing was changed.`);
  });
  try {
    const installedAt = now();
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    withStore(folder, (store) =>
      store.transaction(() => {
        store.saveInstallation(installedAt);
        store.saveCheck(warnings, installedAt);
      }),
    );
    writeConfig(folder, { ...project, agy_path: agyPath });
    writeFileSync(folderPaths(folder).bunfig, "");
    await bundleHook(folder);
    await writeHookGroup(hooks, commands);
  } catch (error) {
    throw new Error(
      `The installation didn't finish: ${reasonOf(error)}\nInstall again to finish it.`,
    );
  }
  print(group ? "The hook is updated.\n" : "The hook is installed.\n");
  if (group?.enabled === false) print(`${turnedOff(hooks)}\n`);
  if (!agyPath) {
    print(
      "agy wasn't found, so this machine reports its use but not the quota. If you install it, install the hook again.\n",
    );
  }
}

/** Everything that can fail before the machine is changed. */
async function prepare(system: System, folder: string, hooks: string) {
  const { platform, bunPath, env, print } = system;
  const group = await readHookGroup(hooks);
  const command = (subcommand: "stop" | "before-turn") =>
    hookCommand({ platform, bunPath, folder, subcommand });
  const commands = {
    stop: command("stop"),
    beforeTurn: command("before-turn"),
  };
  const reports = readReports(folder);
  if (reports.state === "unreadable") {
    throw new Error(unreadable(folder, reports.reason));
  }
  const saved = readConfig(folder);
  const project = await askProject(system, saved);
  print("Checking them with the project...\n");
  const answer = await sendReport(project, { report_id: crypto.randomUUID() });
  if (answer.outcome !== "accepted") {
    throw new Error(explain(answer));
  }
  const agyPath =
    Bun.which("agy", { PATH: env.PATH ?? "" }) ?? saved?.agy_path ?? null;
  return {
    group,
    commands,
    project,
    warnings: answer.warnings,
    agyPath,
  };
}

type Refusal = Exclude<Answer, { outcome: "accepted" }>;

function explain({ outcome, message }: Refusal): string {
  if (outcome !== "unreached") return `${message}.`;
  const status = /\(HTTP (\d+)\)/.exec(message)?.[1];
  switch (status) {
    case undefined:
      return `${message}: check the address and the connection.`;
    case "401":
    case "403":
      return `${message}: check the publishable key.`;
    default:
      return `${message}: check the address, and that the project is running.`;
  }
}

async function askProject(
  system: System,
  saved: Config | null,
): Promise<Project> {
  const [url = "", publishable_key = "", device_key = ""] = await ask(system, [
    {
      text: "The project's address",
      saved: saved?.url,
      check: checkAddress,
    },
    {
      text: "The project's publishable key",
      saved: saved?.publishable_key,
      check: checkPublishableKey,
    },
    {
      text: "This machine's device key",
      saved: saved?.device_key,
      isHidden: true,
      check: checkKey,
    },
  ]);
  return { url, publishable_key, device_key };
}

function checkAddress(answer: string): string {
  if (!URL.canParse(answer)) throw new Error("That isn't a valid address.");
  const { protocol, hostname, origin, pathname } = new URL(answer);
  if (
    protocol !== "https:" &&
    !(protocol === "http:" && UNENCRYPTED_HOSTS.includes(hostname))
  ) {
    throw new Error(
      "The address has to start with https://, so the device key travels encrypted.",
    );
  }
  return `${origin}${pathname}`.replace(/\/+$/, "");
}

function checkPublishableKey(answer: string): string {
  if (isSecretKey(answer)) {
    throw new Error(
      "That is one of the project's secret keys, which must never leave its owner. Give the publishable one, which starts with sb_publishable_.",
    );
  }
  return checkKey(answer);
}

function checkKey(answer: string): string {
  if (!/^[\x21-\x7e]+$/.test(answer)) {
    throw new Error(
      "That isn't a valid key: it has spaces or characters no key has.",
    );
  }
  return answer;
}

function isSecretKey(key: string): boolean {
  if (/sb_secret_/i.test(key)) return true;
  try {
    const payload: unknown = JSON.parse(
      Buffer.from(key.split(".")[1] ?? "", "base64url").toString(),
    );
    return (
      typeof payload === "object" &&
      payload !== null &&
      "role" in payload &&
      payload.role === "service_role"
    );
  } catch {
    return false;
  }
}

/** Asks the questions in order. An empty answer is the saved one, and a refused answer ends it. */
async function ask(
  { input, print, platform, env }: System,
  questions: Question[],
): Promise<string[]> {
  const isTerminal = input.isTTY === true;
  // Git Bash can hand Bun a pipe while its own window goes on showing what is typed.
  if (platform === "win32" && !isTerminal && env.MSYSTEM) {
    throw new Error(
      "This terminal would show the device key as you type it. Install from PowerShell or cmd.",
    );
  }
  let linesRead = 0;
  let isMuted = false;
  const echo = new Writable({
    write(chunk, _, done) {
      if (!isMuted) print(String(chunk));
      done();
    },
  });
  const reader = createInterface({
    input,
    output: isTerminal ? echo : undefined,
    terminal: isTerminal,
    historySize: 0,
  });
  // Lines pasted together arrive in one go, so the echo has to stop before the next one is read.
  reader.on("line", () => {
    linesRead += 1;
    const next = questions[linesRead];
    isMuted = !next || next.isHidden === true;
  });
  reader.on("SIGINT", () => reader.close());
  const lines = reader[Symbol.asyncIterator]();
  try {
    const answers: string[] = [];
    for (const { text, saved, isHidden, check } of questions) {
      const prompt = [
        text,
        isTerminal && isHidden ? ", which isn't shown as you type" : "",
        saved ? " (Enter keeps the saved one)" : "",
        ": ",
      ].join("");
      if (isTerminal && !isHidden) {
        reader.setPrompt(prompt);
        reader.prompt();
      } else {
        print(prompt);
      }
      const { value, done } = await lines.next();
      if (isHidden || !isTerminal) print("\n");
      if (done && isTerminal) throw new Error("Cancelled.");
      const answer = (done ? "" : value.trim()) || saved;
      if (!answer) throw new Error(`${text} is needed.`);
      answers.push(check(answer));
    }
    return answers;
  } finally {
    reader.close();
  }
}

async function showStatus(system: System): Promise<void> {
  const folder = configFolder(system);
  const hooks = hooksPath(system);
  const group = await readHookGroup(hooks);
  if (!group) {
    system.print(
      existsSync(folder)
        ? `The hook isn't installed: it's missing from ${hooks}, but its saved data is still in ${folder}. Install it again, or remove it to delete the data.\n`
        : `${NOT_INSTALLED}\n`,
    );
    return;
  }
  const elsewhere = otherFolders(system, group, folder);
  const reports = readReports(folder);
  const problems = [
    ...commandProblems(system, group),
    ...elsewhere.map(
      (other) => `it runs from ${other}, and not from ${folder}`,
    ),
  ];
  const isElsewhere = elsewhere.some(isThere);
  if (!isElsewhere) problems.push(...fileProblems(folder, reports));
  const lines =
    problems.length > 0
      ? [
          "The hook is installed, but it can't work:",
          ...problems.map((problem) => `- ${problem}`),
        ]
      : ["The hook is installed."];
  if (!group.enabled) lines.push(turnedOff(hooks));
  if (isElsewhere) {
    lines.push(
      ...elsewhere.map(
        (other) => `To check that one, ${pointAt(system, other)}.`,
      ),
    );
  } else if (reports.state === "unreadable") {
    lines.push(unreadable(folder, reports.reason));
  } else {
    if (problems.length > 0) lines.push("Install it again to repair it.");
    if (reports.state === "ready") lines.push(...describe(reports));
  }
  system.print(`${lines.join("\n")}\n`);
}

function commandProblems(
  { platform }: System,
  { commands }: HookGroup,
): string[] {
  const problems = (
    [
      ["Stop", "stop", commands.stop],
      ["PreInvocation", "before-turn", commands.beforeTurn],
    ] as const
  ).flatMap(([event, subcommand, line]) => {
    if (line === undefined) return [`its command on ${event} is missing`];
    const command = readHookCommand(line, platform);
    if (command?.subcommand !== subcommand) {
      return [`its command on ${event} isn't the one the installer writes`];
    }
    return existsSync(command.bunPath)
      ? []
      : [`the Bun it runs with no longer exists: ${command.bunPath}`];
  });
  return [...new Set(problems)];
}

/** The folders the group's commands run from, other than this one. */
function otherFolders(
  { platform }: System,
  { commands }: HookGroup,
  folder: string,
): string[] {
  const folders = [commands.stop, commands.beforeTurn].flatMap((line) => {
    const other = line && readHookCommand(line, platform)?.folder;
    return other && !isSameFolder(other, folder) ? [other] : [];
  });
  return [...new Set(folders)];
}

function isSameFolder(one: string, another: string): boolean {
  const real = (path: string) => (existsSync(path) ? realpathSync(path) : path);
  return relative(real(one), real(another)) === "";
}

function pointAt({ platform }: System, folder: string): string {
  const variable = platform === "win32" ? "APPDATA" : "XDG_CONFIG_HOME";
  return `run this again with ${variable} set to ${dirname(folder)}`;
}

function fileProblems(folder: string, reports: SavedReports): string[] {
  const { config, hook, bunfig, state } = folderPaths(folder);
  const broken = [hook, bunfig].filter((path) => !existsSync(path));
  if (!hasConfig(folder)) broken.push(config);
  if (reports.state !== "ready") broken.push(state);
  return broken.map((path) => `missing or damaged: ${path}`);
}

function hasConfig(folder: string): boolean {
  try {
    return readConfig(folder) !== null;
  } catch {
    return false;
  }
}

function describe({
  installedAt,
  status: { waiting, refused, lastSuccess, lastError },
}: Extract<SavedReports, { state: "ready" }>): string[] {
  const lines = [
    lastSuccess
      ? `Last report sent: ${formatTime(lastSuccess)}.`
      : `No use sent yet, since it was installed on ${formatTime(installedAt)}.`,
    waiting === 0
      ? "No reports are waiting to be sent."
      : `${count(waiting, "is", "are")} waiting to be sent.`,
  ];
  if (refused > 0) {
    lines.push(
      `${count(refused, "was", "were")} refused as invalid and won't be sent again.`,
    );
  }
  if (lastError && lastError.at >= (lastSuccess ?? lastError.at)) {
    lines.push(
      `Last error, ${formatTime(lastError.at)}: ${lastError.message}.`,
    );
  }
  return lines;
}

async function remove(system: System): Promise<void> {
  const { print } = system;
  const folder = configFolder(system);
  const hooks = hooksPath(system);
  const group = await readHookGroup(hooks);
  const elsewhere = group
    ? otherFolders(system, group, folder).filter(isThere)
    : [];
  const wasInHooks = await removeHookGroup(hooks);
  const hadFolder = isThere(folder);
  if (!wasInHooks && !hadFolder) {
    print(`${NOT_INSTALLED}\n`);
    return;
  }
  if (hadFolder) {
    print(`${waitingWhenRemoved(readReports(folder))}\n`);
    await deleteFolder(system, folder);
  } else {
    print(`There was no saved data in ${folder}.\n`);
  }
  if (elsewhere.length > 0) {
    const [other = ""] = elsewhere;
    throw new Error(
      `The hook no longer runs, but its data and the device key are still in ${elsewhere.join(" and ")}, where it was installed.\nTo delete them, ${pointAt(system, other)}.`,
    );
  }
  print(
    'The hook is removed. Its device key keeps working until the owner revokes it: "Revoke a device key" in supabase/README.md.\n',
  );
}

function waitingWhenRemoved(reports: SavedReports): string {
  switch (reports.state) {
    case "missing":
      return "No reports were waiting to be sent.";
    case "unreadable":
      return "The saved reports can't be read, so how many were waiting isn't known.";
    case "ready": {
      const { waiting } = reports.status;
      return waiting === 0
        ? "No reports were waiting to be sent."
        : `${count(waiting, "was", "were")} waiting to be sent.`;
    }
  }
}

/** On Windows a folder can't be deleted while an upload runs in it, so this waits for it. */
async function deleteFolder(
  { print, deleteLimitMs = DELETE_LIMIT_MS }: System,
  folder: string,
): Promise<void> {
  const limit = performance.now() + deleteLimitMs;
  for (let attempt = 1; ; attempt++) {
    let reason = "it's still there";
    try {
      if (lstatSync(folder).isSymbolicLink()) {
        const left = await deleteLinked(folder);
        if (left) print(`${left} has other files, so it stays.\n`);
      } else {
        await rm(folderPaths(folder).config, { force: true });
        await rm(folder, { recursive: true, force: true });
      }
    } catch (error) {
      reason = reasonOf(error);
    }
    if (!isThere(folder)) return;
    if (performance.now() > limit) {
      throw new Error(
        `The hook no longer runs, but its saved data couldn't be deleted from ${folder}: ${reason}\nRemove it again in a minute.`,
      );
    }
    if (attempt === 1) {
      print(`${folder} can't be deleted yet (${reason}). Trying again...\n`);
    }
    await Bun.sleep(DELETE_RETRY_MS);
  }
}

/** Deletes a link and only our files behind it. Returns the folder behind it when it has others. */
async function deleteLinked(link: string): Promise<string | undefined> {
  let left: string | undefined;
  if (existsSync(link)) {
    const target = await realpath(link);
    const { config, hook, bunfig, state } = folderPaths(target);
    const sideFiles = ["-journal", "-wal", "-shm"].map(
      (suffix) => `${state}${suffix}`,
    );
    for (const path of [config, hook, bunfig, state, ...sideFiles]) {
      await rm(path, { force: true });
    }
    if (readdirSync(target).length > 0) left = target;
    else await rmdir(target);
  }
  await unlink(link);
  return left;
}

function isThere(path: string): boolean {
  return lstatSync(path, { throwIfNoEntry: false }) !== undefined;
}

function readReports(folder: string): SavedReports {
  const { state } = folderPaths(folder);
  try {
    // Opening a database that is missing or empty would create it.
    if (!statSync(state, { throwIfNoEntry: false })?.size) {
      return { state: "missing" };
    }
    return withStore(folder, (store) => {
      const installedAt = store.installedAt();
      return installedAt
        ? { state: "ready", installedAt, status: store.status() }
        : { state: "missing" };
    });
  } catch (error) {
    return { state: "unreadable", reason: reasonOf(error) };
  }
}

function withStore<T>(folder: string, use: (store: Store) => T): T {
  const store = openStore(folder);
  try {
    return use(store);
  } finally {
    store.close();
  }
}

function hooksPath({ home }: System): string {
  return join(home, ".gemini", "config", "hooks.json");
}

function turnedOff(hooks: string): string {
  return `It's turned off, so it doesn't run: its group has "enabled": false in ${hooks}.`;
}

function unreadable(folder: string, reason: string): string {
  return `${folderPaths(folder).state} can't be read (${reason}). If it's damaged, delete it and install again: the reports waiting in it are lost.`;
}

function count(reports: number, one: string, many: string): string {
  return reports === 1 ? `1 report ${one}` : `${reports} reports ${many}`;
}

function formatTime(time: Date): string {
  return `${time.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : "Something unexpected failed";
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2), {
    platform: process.platform,
    env: process.env,
    home: homedir(),
    bunPath: process.execPath,
    now: () => new Date(),
    input: process.stdin,
    print: (text) => process.stdout.write(text),
    printError: (text) => process.stderr.write(text),
  });
}
