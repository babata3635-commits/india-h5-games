import { afterEach, describe, expect, it, vi } from "vitest";
import { earlyFrameScript, gameFrameUrl } from "./game-frame";

const O = "https://sunqq.app";
const JET = "/games/jet/index.html";
const AD = "?utm_source=facebook&utm_medium=paid&utm_id=120";

/** 跑一遍抢跑脚本，返回它给 iframe 设的地址 */
function early(iframeUrl: string, search: string) {
  const f = { tagName: "IFRAME", getAttribute: () => null, addEventListener: () => {}, src: "" };
  vi.stubGlobal("document", { currentScript: { previousElementSibling: f } });
  vi.stubGlobal("location", { origin: O, pathname: "/game/x", search });
  vi.stubGlobal("localStorage", { getItem: () => null });
  vi.stubGlobal("window", { addEventListener: () => {}, removeEventListener: () => {} });
  new Function(earlyFrameScript(iframeUrl))();
  return f.src;
}

describe("game frame url", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("skips the menu only for ad clicks into games that support it", () => {
    const auto = (u: string, q: string) => gameFrameUrl(u, O, "hl", q).searchParams.get("auto");
    expect(auto(JET, AD)).toBe("1");
    expect(auto(JET, "?utm_medium=paid_social")).toBe("1");
    expect(auto("/games/kancha/index.html", AD)).toBe("1");
    expect(auto(JET, "")).toBeNull();
    expect(auto(JET, "?utm_source=share&utm_medium=whatsapp")).toBeNull();
    expect(auto("/games/carrom/index.html", AD)).toBeNull();
  });

  it("gives the same url as the inline early script, so the game loads once", () => {
    for (const u of [JET, "/games/carrom/index.html"])
      for (const q of ["", AD, "?utm_medium=CPC", "?utm_medium=email", "?room=abcdef&utm_id=1"])
        expect(early(u, q)).toBe(gameFrameUrl(u, O, "hl", q).toString());
  });
});
