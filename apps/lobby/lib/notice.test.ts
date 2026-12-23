import { describe, expect, it } from "vitest";
import { noticeAt, noticeNext, pickLang } from "./notice";

const cfg = { intervalSec: 60, items: [{ holdSec: 10 }, { holdSec: 5 }] };
const T0 = 135_000 * 1000; // 一轮 = 60+10+60+5 = 135 秒的整数倍
const at = (sec: number, alone = false) => noticeAt(cfg, T0 + sec * 1000, alone)?.i ?? null;

describe("系统通知排队", () => {
  it("人气动态开着：隔 60 秒插播一条，按各自停留时间，轮着来", () => {
    expect([0, 59, 60, 69, 70, 129, 130, 134, 135].map((s) => at(s))).toEqual([null, null, 0, 0, null, null, 1, 1, null]);
  });
  it("人气动态关着或间隔填 0：一条接一条，不留空", () => {
    const seq = (f: (s: number) => number | null) => Array.from({ length: 30 }, (_, s) => f(s));
    const alone = seq((s) => at(s, true));
    expect(alone).not.toContain(null);
    expect(alone.filter((x) => x === 0)).toHaveLength(20);
    expect(seq((s) => noticeAt({ ...cfg, intervalSec: 0 }, T0 + s * 1000, false)?.i ?? null)).toEqual(alone);
  });
  it("给出这一条从什么时候开始放的（中途打开页面、切全屏时接着滚动）", () => {
    expect(noticeAt(cfg, T0 + 64_500, false)).toEqual({ i: 0, since: T0 + 60_000 });
  });
  it("下一次变化的时间：到点前后正好换", () => {
    for (const s of [0, 30, 60, 65, 70, 129, 131, 134.5]) {
      const now = T0 + s * 1000;
      const next = now + noticeNext(cfg, now, false);
      expect(noticeAt(cfg, next - 1, false)).toEqual(noticeAt(cfg, now, false));
      expect(noticeAt(cfg, next, false)).not.toEqual(noticeAt(cfg, now, false));
    }
  });
  it("没有通知时不出现", () => {
    expect(noticeAt({ intervalSec: 60, items: [] }, T0, false)).toBeNull();
    expect(noticeAt({ intervalSec: 0, items: [] }, T0, true)).toBeNull();
  });
  it("缺一种语言时用另一种", () => {
    expect(pickLang("hi", "Hello", "")).toBe("Hello");
    expect(pickLang("en", "", "नमस्ते")).toBe("नमस्ते");
    expect(pickLang("hi", "Hello", "नमस्ते")).toBe("नमस्ते");
  });
});
