import { describe, expect, it } from "vitest";
import { dayCurve, gamePlaying, hypeEvent, onlineCount } from "./hype";
import type { GameDefinition } from "@/data/games";

const cfg = { onlineMin: 800, onlineMax: 3000 };
// 2026-12-21 印度时间 21:00 = UTC 15:30；04:00 = 前一天 UTC 22:30
const peak = Date.UTC(2026, 11, 21, 15, 30);
const low = Date.UTC(2026, 11, 20, 22, 30);

describe("人气展示", () => {
  it("晚上 9 点最热、凌晨最冷，在线人数落在范围里（含 ±3% 抖动）", () => {
    expect(dayCurve(peak)).toBeCloseTo(1, 5);
    expect(dayCurve(low)).toBeLessThan(0.05);
    for (let m = 0; m < 1440; m += 7) {
      const n = onlineCount(cfg, low + m * 60_000);
      expect(n).toBeGreaterThanOrEqual(800 * 0.97 - 1);
      expect(n).toBeLessThanOrEqual(3000 * 1.03 + 1);
    }
    expect(onlineCount(cfg, peak)).toBeGreaterThan(onlineCount(cfg, low) * 2);
  });
  it("同一分钟结果固定；每款游戏有人在玩", () => {
    expect(onlineCount(cfg, peak + 1000)).toBe(onlineCount(cfg, peak + 50_000));
    expect(gamePlaying(cfg, "jet", peak)).toBe(gamePlaying(cfg, "jet", peak + 30_000));
    expect(gamePlaying(cfg, "jet", low)).toBeGreaterThan(0);
  });
  it("动态只用给的游戏，不出现竞猜", () => {
    const games = [{ slug: "jet", title: "Jugaad Jet" }, { slug: "diya", title: "Diya Glow" }] as GameDefinition[];
    for (let i = 0; i < 200; i++) {
      const e = hypeEvent(i, games)!;
      if (e.kind !== "rank") expect(["jet", "diya"]).toContain(e.game.slug);
      else expect(e.level).toBeGreaterThanOrEqual(2);
    }
    expect(hypeEvent(1, [])).toBeNull();
  });
  it("关卡不超过游戏实际关数；没有关卡的游戏只显示开始玩", () => {
    const only = (slug: string) => Array.from({ length: 500 }, (_, i) => hypeEvent(i, [{ slug } as GameDefinition])!);
    const levels = only("bhoot").flatMap((e) => (e.kind === "level" ? [e.level] : []));
    expect(levels.length).toBeGreaterThan(0);
    expect(Math.max(...levels)).toBeLessThanOrEqual(30);
    expect(only("carrom").some((e) => e.kind === "level")).toBe(false);
  });
});
