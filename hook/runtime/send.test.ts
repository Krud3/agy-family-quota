import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Project, sendReport, sendWaitingReports } from "./send.ts";
import { openStore, type Report, type Store } from "./store.ts";

const NOW = new Date("2026-12-22T04:20:00Z");
const TIME_LIMIT_MS = 3_000;
const SHORT_TIME_LIMIT_MS = 500;
const DEVICE_KEY = "device-key-of-the-test";
const PUBLISHABLE_KEY = "sb_publishable_of_the_test";
const FIRST = "6f0c1b52-0000-4000-8000-000000000001";
const SECOND = "6f0c1b52-0000-4000-8000-000000000002";
const NEAR = { group: "gemini", kind: "share_80", used: 0.214, share: 0.25 };
const FAMILY = { group: "claude_gpt", kind: "family_15", remaining: 0.149 };

type Received = { method: string; path: string; headers: Headers; body: Sent };
type Sent = { device_key: string; report: Report };
type Handler = (reportId: string) => Response | Promise<Response>;

const report = (id: string): Report => ({
  report_id: id,
  usage: [
    {
      model: "gemini-4-hydrogen-low",
      used_at: "2026-12-22T04:19:12Z",
      input_tokens: 18721,
      cached_tokens: 0,
      output_tokens: 210,
    },
  ],
});

const accepted = (warnings: unknown[] = []) => Response.json({ warnings });

const databaseError = (code: string, status: number) =>
  Response.json(
    { code, message: "Said by the server", details: null, hint: null },
    { status },
  );

const page = (status: number) =>
  new Response("<html>Sign in to this network</html>", {
    status,
    headers: { "content-type": "text/html" },
  });

const unfinished = () =>
  new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"warnings":'));
      },
    }),
    { headers: { "content-type": "application/json" } },
  );

let folder: string;
let store: Store;
let servers: Bun.Server<undefined>[];

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "agy send "));
  store = openStore(folder);
  servers = [];
});

afterEach(async () => {
  store.close();
  for (const server of servers) await server.stop(true);
  rmSync(folder, { recursive: true, force: true });
});

function serve(answer: Handler) {
  const received: Received[] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const body: Sent = JSON.parse(await request.text());
      received.push({
        method: request.method,
        path: new URL(request.url).pathname,
        headers: request.headers,
        body,
      });
      return answer(body.report.report_id);
    },
  });
  servers.push(server);
  return {
    project: projectAt(`http://127.0.0.1:${server.port}`),
    received,
    ids: () => received.map(({ body }) => body.report.report_id),
  };
}

function projectAt(url: string): Project {
  return { url, publishable_key: PUBLISHABLE_KEY, device_key: DEVICE_KEY };
}

async function projectWithoutConnection(): Promise<Project> {
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: () => accepted(),
  });
  const { port } = server;
  await server.stop(true);
  return projectAt(`http://127.0.0.1:${port}`);
}

const sendAll = (project: Project, limitMs = TIME_LIMIT_MS) =>
  sendWaitingReports(store, project, () => NOW, limitMs);

const waitingIds = () =>
  store.waitingReports().map(({ report_id }) => report_id);

test("No connection: both reports are sent later, the older one first", async () => {
  store.queueReport(report(FIRST));
  await sendAll(await projectWithoutConnection());
  expect(waitingIds()).toEqual([FIRST]);
  expect(store.status().lastSuccess).toBeNull();
  expect(store.status().lastError).toEqual({
    at: NOW,
    message: "No usable answer from the project's address",
  });

  store.queueReport(report(SECOND));
  const database = serve(() => accepted());
  await sendAll(database.project);

  expect(database.ids()).toEqual([FIRST, SECOND]);
  expect(waitingIds()).toEqual([]);
  expect(store.status().lastSuccess).toEqual(NOW);
});

test("The answer got lost: the report is sent again with the same identifier, and its warnings arrive", async () => {
  let answers = 0;
  const database = serve(() => {
    answers += 1;
    return answers === 1 ? unfinished() : accepted([NEAR]);
  });
  store.queueReport(report(FIRST));

  await sendAll(database.project, SHORT_TIME_LIMIT_MS);
  expect(waitingIds()).toEqual([FIRST]);

  await sendAll(database.project);
  expect(database.received.map(({ body }) => body.report)).toEqual([
    report(FIRST),
    report(FIRST),
  ]);
  expect(waitingIds()).toEqual([]);
  expect(store.takeWarnings(NOW)).toEqual([
    { group: "gemini", kind: "share_80", used: 0.214, share: 0.25 },
  ]);
});

test("The key is refused: the reports stay on the machine and the rest aren't tried", async () => {
  const database = serve(() => databaseError("28000", 403));
  store.queueReport(report(FIRST));
  store.queueReport(report(SECOND));

  await sendAll(database.project);

  expect(database.ids()).toEqual([FIRST]);
  expect(waitingIds()).toEqual([FIRST, SECOND]);
  expect(store.status()).toEqual({
    waiting: 2,
    refused: 0,
    lastSuccess: null,
    lastError: { at: NOW, message: "The database refused the device key" },
  });
});

test("The report is refused as invalid: it is set aside and the ones after it are sent", async () => {
  const database = serve((id) =>
    id === FIRST ? databaseError("22023", 400) : accepted(),
  );
  store.queueReport(report(FIRST));
  store.queueReport(report(SECOND));

  await sendAll(database.project);

  expect(database.ids()).toEqual([FIRST, SECOND]);
  expect(store.status()).toEqual({
    waiting: 0,
    refused: 1,
    lastSuccess: NOW,
    lastError: {
      at: NOW,
      message: "The database refused a report as invalid",
    },
  });

  await sendAll(database.project);

  expect(database.ids()).toEqual([FIRST, SECOND]);
});

test.each([301, 302, 303, 307, 308])(
  "The server redirects with %i: the other address gets nothing and the report waits",
  async (status) => {
    let visits = 0;
    const other = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch() {
        visits += 1;
        return accepted();
      },
    });
    servers.push(other);
    const location = `http://127.0.0.1:${other.port}/`;
    const database = serve(
      () => new Response(null, { status, headers: { location } }),
    );
    store.queueReport(report(FIRST));

    await sendAll(database.project);

    expect(database.ids()).toEqual([FIRST]);
    expect(visits).toBe(0);
    expect(waitingIds()).toEqual([FIRST]);
  },
);

test("an answer that isn't the database's leaves every report waiting", async () => {
  const portal = serve(() => page(200));
  store.queueReport(report(FIRST));
  store.queueReport(report(SECOND));

  await sendAll(portal.project);

  expect(portal.ids()).toEqual([FIRST]);
  expect(store.status()).toEqual({
    waiting: 2,
    refused: 0,
    lastSuccess: null,
    lastError: {
      at: NOW,
      message: "No usable answer from the project's address (HTTP 200)",
    },
  });
});

test.each(["", "/", "//"])(
  "a check with only an identifier goes to report_usage, with the address ending in '%s'",
  async (ending) => {
    const database = serve(() => accepted());
    const { url } = database.project;

    const answer = await sendReport(
      { ...database.project, url: `${url}${ending}` },
      { report_id: FIRST },
      TIME_LIMIT_MS,
    );

    expect(answer).toEqual({ outcome: "accepted", warnings: [] });
    expect(database.received).toHaveLength(1);
    const [request] = database.received;
    expect(request?.method).toBe("POST");
    expect(request?.path).toBe("/rest/v1/rpc/report_usage");
    expect(request?.headers.get("apikey")).toBe("sb_publishable_of_the_test");
    expect(request?.headers.get("authorization")).toBeNull();
    expect(request?.headers.get("content-type")).toStartWith(
      "application/json",
    );
    expect(request?.body).toEqual({
      device_key: "device-key-of-the-test",
      report: { report_id: FIRST },
    });
  },
);

test("warnings with another shape are dropped, and unknown fields with them", async () => {
  const database = serve(() =>
    accepted([
      null,
      "share_80",
      [],
      {},
      { ...NEAR, group: "other" },
      { ...NEAR, kind: "share_90" },
      { ...NEAR, used: "0.2" },
      { ...NEAR, used: -1 },
      { group: "gemini", kind: "share_100", used: 0.3 },
      { group: "gemini", kind: "family_15", used: 0.3, share: 0.25 },
      { ...NEAR, text: "Something else" },
      { ...NEAR, kind: "share_100" },
      FAMILY,
    ]),
  );

  expect(
    await sendReport(database.project, report(FIRST), TIME_LIMIT_MS),
  ).toEqual({
    outcome: "accepted",
    warnings: [
      { group: "gemini", kind: "share_80", used: 0.214, share: 0.25 },
      { group: "gemini", kind: "share_100", used: 0.214, share: 0.25 },
      { group: "claude_gpt", kind: "family_15", remaining: 0.149 },
    ],
  });
});

test("a number too big to be one drops its warning", async () => {
  const database = serve(
    () =>
      new Response(
        '{"warnings":[{"group":"gemini","kind":"family_15","remaining":1e999}]}',
      ),
  );

  expect(
    await sendReport(database.project, report(FIRST), TIME_LIMIT_MS),
  ).toEqual({ outcome: "accepted", warnings: [] });
});

test.each([
  ["22023", 500, "invalid"],
  ["28000", 400, "key_refused"],
  ["28000", 401, "key_refused"],
  ["57014", 500, "unreached"],
  ["PGRST202", 404, "unreached"],
])(
  "the code decides and not the status: %s with %i is %s",
  async (code, status, outcome) => {
    const database = serve(() => databaseError(code, status));

    expect(
      await sendReport(database.project, report(FIRST), TIME_LIMIT_MS),
    ).toMatchObject({ outcome });
  },
);

const NOT_THE_DATABASE: [string, () => Response][] = [
  ["a page with 200", () => page(200)],
  ["a page with 403", () => page(403)],
  ["a page with 502", () => page(502)],
  ["an empty 204", () => new Response(null, { status: 204 })],
  ["a 200 without warnings", () => Response.json({ ok: true })],
  [
    "a 200 whose warnings aren't a list",
    () => Response.json({ warnings: "none" }),
  ],
  ["a 200 with null", () => Response.json(null)],
  ["a 400 with null", () => Response.json(null, { status: 400 })],
  ["a list with 200", () => Response.json([])],
  [
    "a numeric code",
    () => Response.json({ code: 22023, message: "No" }, { status: 400 }),
  ],
  [
    "a gateway that refuses the publishable key",
    () => Response.json({ message: "Invalid API key" }, { status: 401 }),
  ],
];

test.each(NOT_THE_DATABASE)(
  "%s isn't an answer from the database",
  async (_name, answer) => {
    const other = serve(answer);

    expect(
      await sendReport(other.project, report(FIRST), TIME_LIMIT_MS),
    ).toMatchObject({ outcome: "unreached" });
  },
);

const NEVER_ENDING: [string, Handler, string][] = [
  [
    "never comes",
    () => new Promise<Response>(() => {}),
    "No usable answer from the project's address",
  ],
  [
    "never ends",
    () => unfinished(),
    "No usable answer from the project's address (HTTP 200)",
  ],
];

test.each(NEVER_ENDING)(
  "an answer that %s stops at the time limit",
  async (_name, answer, message) => {
    const database = serve(answer);

    expect(
      await sendReport(database.project, report(FIRST), SHORT_TIME_LIMIT_MS),
    ).toEqual({ outcome: "unreached", message });
  },
);

test("an address or a key that can't be sent is no answer, without repeating them", async () => {
  const database = serve(() => accepted());
  const broken: Project[] = [
    { ...database.project, publishable_key: "sb_publishable\nbroken" },
    { ...database.project, url: "not an address" },
  ];

  for (const project of broken) {
    expect(await sendReport(project, report(FIRST), TIME_LIMIT_MS)).toEqual({
      outcome: "unreached",
      message: "No usable answer from the project's address",
    });
  }
  expect(database.received).toEqual([]);
});

test.each([
  ["22023", 400],
  ["28000", 403],
  ["XX000", 500],
])(
  "the error kept after %s has nothing from the server nor the keys",
  async (code, status) => {
    const text = `Leaked ${DEVICE_KEY} ${PUBLISHABLE_KEY}`;
    const database = serve(() =>
      Response.json(
        { code, message: text, details: text, hint: text },
        { status, statusText: "Leaked" },
      ),
    );
    store.queueReport(report(FIRST));

    await sendAll(database.project);

    const message = store.status().lastError?.message ?? "";
    expect(message).not.toBe("");
    for (const secret of ["Leaked", DEVICE_KEY, PUBLISHABLE_KEY]) {
      expect(message).not.toContain(secret);
    }
  },
);
