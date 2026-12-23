import { describe, expect, it } from "vitest";
import { endOfToday, installEnv } from "./install";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko)";

describe("installEnv", () => {
  it("separates normal browsers from in-app browsers", () => {
    expect(installEnv(`${IPHONE} Version/18.0 Mobile/15E148 Safari/604.1`)).toBe("ios");
    expect(installEnv(`${ANDROID} Chrome/130.0.0.0 Mobile Safari/537.36`)).toBe("android");
    expect(installEnv(`${IPHONE} Mobile/15E148 Instagram 350.0`)).toBe("inapp-ios");
    expect(installEnv(`${ANDROID.replace("Pixel 7)", "Pixel 7; wv)")} Chrome/130 Mobile [FB_IAB/FB4A;FBAV/480]`)).toBe("inapp-android");
  });
  it("treats a touch Macintosh as iPad", () => {
    expect(installEnv("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605", 5)).toBe("ios");
  });
});

it("closing hides the tip until local midnight only", () => {
  const now = new Date(2026, 11, 31, 20, 15);
  expect(endOfToday(now)).toBe(new Date(2027, 0, 1).getTime());
});
