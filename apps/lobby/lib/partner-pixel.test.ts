import { describe, expect, it } from "vitest";
import { pixelUrls } from "./partner-pixel";

const ad = { placement: "popup", id: "ad 1" };
const go = (kind: "view" | "click", px: object | undefined) => pixelUrls(kind, ad, px, 123, "https://sunqq.app/");

describe("商家像素", () => {
  it("没填就不发", () => {
    expect(go("view", undefined)).toEqual([]);
    expect(go("click", { meta: "", viewUrl: "https://t.example.com/v" })).toEqual([]);
  });
  it("Meta：默认事件名，带上是哪条广告，不带游戏页地址", () => {
    const u = new URL(go("view", { meta: "123456789" })[0]!);
    expect(u.origin + u.pathname).toBe("https://www.facebook.com/tr");
    expect(Object.fromEntries(u.searchParams)).toEqual({ id: "123456789", ev: "SunQQAdView", dl: "https://sunqq.app/", noscript: "1", ts: "123", "cd[ad_id]": "ad 1", "cd[placement]": "popup" });
  });
  it("Meta：事件名和参数用后台填的", () => {
    const u = new URL(go("click", { meta: "123456789", clickEvent: "Lead", params: "campaign=sunqq&slot={placement}" })[0]!);
    expect(u.searchParams.get("ev")).toBe("Lead");
    expect(u.searchParams.get("cd[campaign]")).toBe("sunqq");
    expect(u.searchParams.get("cd[slot]")).toBe("popup");
  });
  it("追踪网址：展示和点击分开，占位符换成真值；不是 https 的不发", () => {
    const px = { viewUrl: "https://t.example.com/v?a={ad_id}&t={timestamp}", clickUrl: "https://t.example.com/c" };
    expect(go("view", px)).toEqual(["https://t.example.com/v?a=ad%201&t=123"]);
    expect(go("click", px)).toEqual(["https://t.example.com/c"]);
    expect(go("click", { clickUrl: "javascript:alert(1)" })).toEqual([]);
  });
});
