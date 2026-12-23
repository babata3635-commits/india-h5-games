import { describe, expect, it } from "vitest";
import { compactSun, walletSun } from "./compact-sun";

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

describe("walletSun", () => {
  it("shows the full number below 10 lakh", () => {
    expect(walletSun(5000)).toBe("5,000");
    expect(walletSun(9_99_999)).toBe("9,99,999");
    expect(walletSun(99_99_999)).toBe("99,99,999");
    expect(walletSun(12_345_678)).toBe("1.2Cr");
    expect(walletSun(99_999, 100_000)).toBe("99,999");
    expect(walletSun(9_87_654, 100_000)).toBe("9.8L");
  });
});
