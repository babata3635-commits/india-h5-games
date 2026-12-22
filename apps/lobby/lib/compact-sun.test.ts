import { describe, expect, it } from "vitest";
import { compactSun } from "./compact-sun";

describe("compactSun", () => {
  it("uses K / L / Cr and never rounds up", () => {
    expect(compactSun(0)).toBe("0");
    expect(compactSun(999)).toBe("999");
    expect(compactSun(5000)).toBe("5K");
    expect(compactSun(24_390)).toBe("24.3K");
    expect(compactSun(99_999)).toBe("99.9K");
    expect(compactSun(150_000)).toBe("1.5L");
    expect(compactSun(1_234_567)).toBe("12.3L");
    expect(compactSun(23_000_000)).toBe("2.3Cr");
  });
});
