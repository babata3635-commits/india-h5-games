import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const track = vi.hoisted(() => vi.fn());
vi.mock("@/lib/track", () => ({ track }));
import { beginSteps, recordStep } from "./play-steps";

const names = () => track.mock.calls.map((c) => c[0]);

describe("new player steps", () => {
  beforeEach(() => {
    track.mockClear();
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("counts each step once, in the first game only", () => {
    beginSteps("carrom");
    beginSteps("goti");
    for (const s of ["play", "move1", "move1", "move5", "play"] as const) recordStep("carrom", s);
    recordStep("goti", "play");
    expect(names()).toEqual(["howto_done", "step_play", "step_move1", "step_move5"]);
  });

  it("ignores returning players, who closed the guide before", () => {
    recordStep("carrom", "play");
    expect(names()).toEqual([]);
  });

  it("counts nothing when storage is blocked", () => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => { throw new Error("blocked"); } });
    beginSteps("carrom");
    recordStep("carrom", "play");
    expect(names()).toEqual([]);
  });
});
