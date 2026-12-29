import { describe, expect, it } from "vitest";
import { allGames } from "@/data/games";
import { APP_HIDDEN_SLUGS, APP_SHELL_CSS, APP_SHELL_SCRIPT, forShell } from "./app-shell";

describe("android app shell", () => {
  it("hides every prediction game in the app and nothing else", () => {
    const shown = forShell(allGames, true);
    expect(shown.some((g) => g.category === "Prediction")).toBe(false);
    expect(shown.length + APP_HIDDEN_SLUGS.length).toBe(allGames.length);
    expect(forShell(allGames, false)).toBe(allGames);
  });
  // 12-29 起竞猜游戏暂时下架，没有竞猜游戏时这条不适用
  it.skipIf(APP_HIDDEN_SLUGS.length === 0)("css hides links to each hidden game", () => {
    expect(APP_HIDDEN_SLUGS.length).toBeGreaterThan(0);
    for (const s of APP_HIDDEN_SLUGS) expect(APP_SHELL_CSS).toContain(`a[href$="/game/${s}"]`);
  });
  it("detects the app from the start url or the android-app referrer, in sessionStorage only", () => {
    expect(APP_SHELL_SCRIPT).toContain('"android"');
    expect(APP_SHELL_SCRIPT).toContain("android-app://app.sunqq");
    expect(APP_SHELL_SCRIPT).toContain("sessionStorage");
    expect(APP_SHELL_SCRIPT).not.toContain("localStorage");
  });
});
