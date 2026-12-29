import { describe, expect, it } from "vitest";
import { APP_SHELL_SCRIPT } from "./app-shell";

describe("android app shell", () => {
  it("detects the app from the start url or the android-app referrer, in sessionStorage only", () => {
    expect(APP_SHELL_SCRIPT).toContain('"android"');
    expect(APP_SHELL_SCRIPT).toContain("android-app://app.sunqq");
    expect(APP_SHELL_SCRIPT).toContain("sessionStorage");
    expect(APP_SHELL_SCRIPT).not.toContain("localStorage");
  });
});
