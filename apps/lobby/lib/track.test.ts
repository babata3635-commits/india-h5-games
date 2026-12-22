import { describe, expect, it } from "vitest";
import { attributionGap, parseLanding, quietPath } from "./track";

const NOW = 1_766_300_000_000;
const HOST = "sunqq.app";

describe("parseLanding", () => {
  it("reads utm_* and click ids", () => {
    const a = parseLanding("https://sunqq.app/game/chakka?utm_source=Facebook&utm_medium=paid_social&utm_campaign=diwali&utm_content=v3&fbclid=IwAR0", "", NOW, HOST)!;
    expect(a).toMatchObject({ source: "facebook", medium: "paid_social", campaign: "diwali", content: "v3", clickType: "fbclid", clickId: "IwAR0" });
    expect(a.landing).toBe("https://sunqq.app/game/chakka?utm_source=Facebook&utm_medium=paid_social&utm_campaign=diwali&utm_content=v3&fbclid=IwAR0");
  });
  it("infers the source from a click id when there is no utm", () => {
    expect(parseLanding("https://sunqq.app/?gclid=abc", "", NOW, HOST)).toMatchObject({ source: "google", medium: "paid", clickType: "gclid" });
    expect(parseLanding("https://sunqq.app/?ttclid=t1", "", NOW, HOST)).toMatchObject({ source: "tiktok", clickType: "ttclid" });
  });
  it("classifies referrers: search, social, other sites", () => {
    expect(parseLanding("https://sunqq.app/", "https://www.google.co.in/", NOW, HOST)).toMatchObject({ source: "google", medium: "organic" });
    expect(parseLanding("https://sunqq.app/", "https://l.facebook.com/", NOW, HOST)).toMatchObject({ source: "facebook", medium: "social" });
    expect(parseLanding("https://sunqq.app/", "https://blog.example.com/x", NOW, HOST)).toMatchObject({ source: "referral", medium: "blog.example.com" });
  });
  it("direct visits and our own pages are not a new source", () => {
    expect(parseLanding("https://sunqq.app/", "", NOW, HOST)).toBeNull();
    expect(parseLanding("https://sunqq.app/game/x", "https://sunqq.app/", NOW, HOST)).toBeNull();
  });
});

describe("quietPath", () => {
  it("is true only on prediction game pages", () => {
    expect(quietPath("/game/hilo")).toBe(true);
    expect(quietPath("/hi/game/hilo")).toBe(true);
    expect(quietPath("/game/chakka")).toBe(false);
    expect(quietPath("/r/mines")).toBe(true);
    expect(quietPath("/")).toBe(false);
  });
});

describe("attributionGap", () => {
  it("wants a re-send until the account is linked, then until _fbp was included", () => {
    expect(attributionGap({ token: null, linkedToken: "", linkedFbp: false })).toBe("link");
    expect(attributionGap({ token: "a", linkedToken: "", linkedFbp: false })).toBe("link");
    expect(attributionGap({ token: "a", linkedToken: "a", linkedFbp: false })).toBe("fbp");
    expect(attributionGap({ token: "a", linkedToken: "a", linkedFbp: true })).toBeNull();
    expect(attributionGap({ token: "b", linkedToken: "a", linkedFbp: true })).toBe("link");
  });
});
