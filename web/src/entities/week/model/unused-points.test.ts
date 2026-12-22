import { describe, expect, test } from "bun:test";
import { unusedPoints } from "@/entities/week";

describe("unusedPoints", () => {
  test("counts whole points, rounded down, without floating point losing one", () => {
    expect(unusedPoints({ share: 0.25, used: 0.04 })).toBe(21);
    expect(unusedPoints({ share: 0.16666666666666666, used: 0.01 })).toBe(15);
  });

  test("is never negative", () => {
    expect(unusedPoints({ share: 0.25, used: 0.31 })).toBe(0);
  });
});
