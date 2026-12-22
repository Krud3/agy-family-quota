import { afterEach, beforeEach } from "bun:test";
import type { Database, Tables } from "@/shared/api";

type Table = keyof (Database["public"]["Tables"] & Database["public"]["Views"]);
type Functions = Database["public"]["Functions"];
type Args<Name extends keyof Functions> = Functions[Name]["Args"];
type Returns<Name extends keyof Functions> = Functions[Name]["Returns"];
type AuthEndpoint = "auth/token" | "auth/user" | "auth/logout";
type Endpoint = Table | keyof Functions | AuthEndpoint;
type Row = Record<string, unknown>;

export type BackendRequest = {
  method: string;
  name: string;
  query: Record<string, string>;
  body: unknown;
};

export type Account = { id: string; email: string };

type Handler = (request: BackendRequest, url: URL) => Response;

const URL_BASE = "http://supabase.test";
const SESSION_KEY = "sb-supabase-auth-token";
const NEVER_EXPIRES = Date.UTC(2100, 0) / 1000;
const NOT_FILTERS = ["select", "order", "limit"];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const failure = (status: number, code: string, message: string) =>
  json({ code, message, details: null, hint: null }, status);

function sessionOf({ id, email }: Account) {
  return {
    access_token: `token-of-${id}`,
    refresh_token: `refresh-of-${id}`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: NEVER_EXPIRES,
    user: {
      id,
      email,
      aud: "authenticated",
      role: "authenticated",
      app_metadata: {},
      user_metadata: {},
      created_at: "2026-01-01T00:00:00Z",
    },
  };
}

function matches(row: Row, column: string, filter: string) {
  if (!(column in row)) throw new Error(`there is no column ${column}`);
  const value = row[column];
  const [, operator, operand = ""] =
    /^(not\.is|\w+)\.(.*)$/s.exec(filter) ?? [];
  switch (operator) {
    case "eq":
      return value !== null && String(value) === operand;
    case "in":
      return (
        value !== null &&
        [...operand.slice(1, -1).matchAll(/"([^"]*)"|[^,]+/g)].some(
          ([whole, quoted]) => (quoted ?? whole) === String(value),
        )
      );
    case "is":
      return String(value) === operand;
    case "not.is":
      return String(value) !== operand;
    default:
      throw new Error(`the filter ${column}=${filter} isn't supported`);
  }
}

function compare(a: unknown, b: unknown) {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a) < String(b) ? -1 : Number(String(a) > String(b));
}

function ordered(rows: Row[], order: string) {
  const keys = order.split(",").map((key) => {
    const [column = "", ...options] = key.split(".");
    const descending = options.includes("desc");
    const nullsFirst =
      options.includes("nullsfirst") ||
      (descending && !options.includes("nullslast"));
    return { column, descending, nullsFirst };
  });
  return rows.toSorted((one, other) => {
    for (const { column, descending, nullsFirst } of keys) {
      const [a, b] = [one[column], other[column]];
      if (a === b) continue;
      if (a === null || b === null) return (a === null) === nullsFirst ? -1 : 1;
      const result = compare(a, b);
      if (result !== 0) return descending ? -result : result;
    }
    return 0;
  });
}

function selected(rows: Row[], select: string) {
  if (select === "*") return rows;
  const columns = select.split(",");
  return rows.map((row) =>
    Object.fromEntries(
      columns.map((column) => {
        if (!(column in row)) throw new Error(`there is no column ${column}`);
        return [column, row[column]];
      }),
    ),
  );
}

function answerRows(all: Row[], params: URLSearchParams) {
  let rows = all.filter((row) =>
    [...params]
      .filter(([column]) => !NOT_FILTERS.includes(column))
      .every(([column, filter]) => matches(row, column, filter)),
  );
  const order = params.get("order");
  if (order) rows = ordered(rows, order);
  const limit = params.get("limit");
  if (limit) rows = rows.slice(0, Number(limit));
  return selected(rows, params.get("select") ?? "*");
}

function endpointOf(url: URL) {
  if (url.origin !== URL_BASE) return url.href;
  return url.pathname
    .replace(/^\/rest\/v1\/(rpc\/)?/, "")
    .replace(/^\/auth\/v1\//, "auth/");
}

export function fakeBackend() {
  const requests: BackendRequest[] = [];
  const unexpected: string[] = [];
  const handlers = new Map<string, Handler>();
  const broken = new Map<string, () => Response>();
  const held = new Map<string, Promise<void>[]>();
  let realFetch: typeof fetch;

  function set(method: string, name: Endpoint, handler: Handler) {
    broken.delete(name);
    handlers.set(`${method} ${name}`, handler);
  }

  async function respond(input: RequestInfo | URL, init?: RequestInit) {
    const url = new URL(input instanceof Request ? input.url : input);
    const request: BackendRequest = {
      method: init?.method ?? "GET",
      name: endpointOf(url),
      query: Object.fromEntries(url.searchParams),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    };
    requests.push(request);

    const handler = handlers.get(`${request.method} ${request.name}`);
    const wait = held.get(request.name)?.shift();
    let answer = broken.get(request.name);
    if (!answer) {
      try {
        if (!handler) throw new Error("nothing answers it");
        const response = handler(request, url);
        answer = () => response;
      } catch (error) {
        const reason = `${request.method} ${url.href}: ${(error as Error).message}`;
        unexpected.push(reason);
        answer = () => failure(400, "UNEXPECTED", reason);
      }
    }
    await wait;
    return answer();
  }

  function account(user: Account) {
    set("POST", "auth/token", ({ query, body }) =>
      query.grant_type === "password" &&
      (body as { email?: string }).email === user.email
        ? json(sessionOf(user))
        : json(
            { code: "invalid_credentials", msg: "Invalid login credentials" },
            400,
          ),
    );
    set("GET", "auth/user", () => json(sessionOf(user).user));
    set("POST", "auth/logout", () => new Response(null, { status: 204 }));
  }

  beforeEach(() => {
    requests.length = 0;
    unexpected.length = 0;
    handlers.clear();
    broken.clear();
    held.clear();
    realFetch = globalThis.fetch;
    globalThis.fetch = respond as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    if (unexpected.length > 0) {
      throw new Error(`Unexpected requests:\n${unexpected.join("\n")}`);
    }
  });

  return {
    requests,
    requestsTo: (name: Endpoint) =>
      requests.filter((request) => request.name === name),
    account,
    signIn(user: Account) {
      account(user);
      localStorage.setItem(SESSION_KEY, JSON.stringify(sessionOf(user)));
    },
    rows<Name extends Table>(name: Name, rows: Tables<Name>[]) {
      set("GET", name, (_, url) => json(answerRows(rows, url.searchParams)));
    },
    answer<Name extends keyof Functions>(
      name: Name,
      result: Returns<Name> | ((args: Args<Name>) => Returns<Name>),
    ) {
      set("POST", name, ({ body }) => {
        const value =
          typeof result === "function" ? result(body as Args<Name>) : result;
        return value === undefined
          ? new Response(null, { status: 204 })
          : json(value);
      });
    },
    refuse(name: Endpoint, message: string, code = "22023") {
      broken.set(name, () =>
        failure(code === "42501" ? 403 : 400, code, message),
      );
    },
    fail(name: Endpoint) {
      broken.set(name, () => failure(500, "XX000", "Internal error"));
    },
    disconnect(name: Endpoint) {
      broken.set(name, () => {
        throw new TypeError("Failed to fetch");
      });
    },
    hold(name: Endpoint) {
      const { promise, resolve } = Promise.withResolvers<void>();
      held.set(name, [...(held.get(name) ?? []), promise]);
      return resolve;
    },
  };
}
