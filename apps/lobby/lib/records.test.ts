import { describe, expect, it } from "vitest";
import { formatRecord, formatTime, shortName } from "./records";

describe("记录榜显示", () => {
  it("名字超过 10 个字用 … 代替，不切坏印地语和 emoji", () => {
    expect(shortName("Priya★")).toBe("Priya★");
    expect(shortName("Gurpreet99")).toBe("Gurpreet99");
    expect(shortName("Gurpreet_king")).toBe("Gurpreet_k…");
    expect(shortName("👨‍👩‍👧".repeat(11))).toBe(`${"👨‍👩‍👧".repeat(10)}…`);
  });
  it("最高记录按游戏写，不写成等级", () => {
    expect(formatTime(247_900)).toBe("4:07");
    expect(formatTime(3_750_000)).toBe("1:02:30");
    expect(formatRecord("carrom", "time", 247_000, "en")).toBe("4:07");
    expect(formatRecord("bazaar", "level", 65, "en")).toBe("Stage 65");
    expect(formatRecord("sadak", "time", 57_426, "en")).toBe("0:57.42");
    expect(formatRecord("jet", "score", 21000, "en")).toBe("21,000");
    expect(formatRecord("shaadi", "level", 3, "hi")).toBe("अध्याय 3");
    expect(formatRecord("chakka", "score", 85, "en")).toBe("85 runs");
    expect(formatRecord("blocks", "score", 14470, "en")).toBe("14,470");
  });
});
