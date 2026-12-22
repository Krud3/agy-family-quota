import { expect, test } from "bun:test";
import { act, render, screen } from "@testing-library/react";
import { GiftsProvider, useRequestsToAnswer } from "@/entities/gift";
import { loadWeek } from "@/entities/week";
import type { Tables } from "@/shared/api";
import { fakeBackend } from "../../../../tests/backend";

const backend = fakeBackend();

const share = (week_id: string): Tables<"week_shares"> => ({
  quota_group: "gemini",
  week_id,
  ends_at: "2026-12-29T04:17:00Z",
  member_id: "ana",
  name: "Ana",
  used: 0,
  share: 0.25,
  given: 0,
  received: 0,
  state: "ok",
});

const gift = (over: Partial<Tables<"gifts">>): Tables<"gifts"> => ({
  id: crypto.randomUUID(),
  requester_id: "bruno",
  giver_id: "ana",
  week_id: "this-week",
  points: 5,
  status: "pending",
  created_at: "2026-12-22T10:00:00Z",
  answered_at: null,
  ...over,
});

function Badge() {
  return <output>{useRequestsToAnswer()}</output>;
}

function open() {
  backend.rows("quota_status", []);
  render(
    <GiftsProvider memberId="ana" loadWeek={loadWeek}>
      <Badge />
    </GiftsProvider>,
  );
}

test("counts what others ask the member in the current weeks", async () => {
  backend.rows("week_shares", [share("this-week")]);
  backend.rows("members", []);
  backend.rows("gifts", [
    gift({}),
    gift({ requester_id: "carla" }),
    gift({ requester_id: "diego", status: "declined" }),
    gift({ requester_id: "ana", giver_id: "bruno" }),
    gift({ requester_id: "carla", giver_id: "bruno" }),
    gift({ week_id: "last-week" }),
  ]);
  open();
  expect(screen.getByRole("status").textContent).toBe("0");
  expect(await screen.findByText("2")).toBeDefined();
});

test("asks for no gifts when no group has a current week", async () => {
  backend.rows("week_shares", []);
  open();
  await act(() => Bun.sleep(20));
  expect(screen.getByRole("status").textContent).toBe("0");
  expect(backend.requestsTo("week_shares")).toHaveLength(1);
  expect(backend.requestsTo("gifts")).toEqual([]);
});
