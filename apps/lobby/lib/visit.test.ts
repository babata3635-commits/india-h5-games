import { describe, expect, it } from "vitest";
import { visibleTimer } from "./visit";

describe("visibleTimer", () => {
  it("counts only the time the page is in front", () => {
    const v = visibleTimer(0, true);
    expect(v.read(4000)).toBe(4000);
    v.set(false, 5000);
    v.set(false, 6000); // visibilitychange + pagehide both fire
    expect(v.read(60_000)).toBe(5000);
    v.set(true, 60_000);
    expect(v.read(61_000)).toBe(6000);
  });
  it("starts at zero when the page opens in the background", () => {
    const v = visibleTimer(0, false);
    expect(v.read(3000)).toBe(0);
    v.set(true, 3000);
    expect(v.read(3500)).toBe(500);
  });
});
