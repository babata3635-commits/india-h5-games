import { beforeEach, describe, expect, it } from 'vitest';
import {
  GUEST_SECONDS,
  addGuestSeconds,
  badgeDue,
  checkLevelProgress,
  gateMode,
  guestLimitReached,
} from './guest-gate';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
});

describe('游客试玩限制', () => {
  it('有关卡的游戏按关卡，其余自研游戏按 Sun，外部游戏按时长', () => {
    expect(gateMode('match3')).toBe('levels');
    expect(gateMode('jet')).toBe('levels');
    expect(gateMode('runner')).toBe('sun');
    expect(gateMode('chakka')).toBe('sun');
    expect(gateMode('gm-some-external-game', false)).toBe('time');
    // Sun 用完是花 Sun 时才知道：打开页面时不挡
    addGuestSeconds('runner', GUEST_SECONDS * 2);
    expect(guestLimitReached('runner')).toBe(false);
  });

  it('通关第 2 关（cleared=2）或开始第 3 关时挡住，并记住', () => {
    expect(checkLevelProgress('match3', { level: 1, score: 10, cleared: 1 })).toBe(false);
    expect(checkLevelProgress('match3', { level: 2, score: 10, cleared: 1 })).toBe(false); // 第 2 关输了
    expect(guestLimitReached('match3')).toBe(false);
    expect(checkLevelProgress('match3', { level: 2, score: 10, cleared: 2 })).toBe(true);
    expect(guestLimitReached('match3')).toBe(true);
    // 没报 cleared 的旧版游戏：报到第 3 关也挡
    expect(checkLevelProgress('diya', { level: 3, score: 0 })).toBe(true);
  });

  it('没关卡的游戏不看关卡号（跑酷的 level 是复活次数）', () => {
    expect(checkLevelProgress('runner', { level: 5, score: 999 })).toBe(false);
    expect(guestLimitReached('runner')).toBe(false);
  });

  it('外部游戏时长按游戏分别累计', () => {
    addGuestSeconds('gm-1', GUEST_SECONDS - 1);
    expect(guestLimitReached('gm-1', false)).toBe(false);
    addGuestSeconds('gm-1', 1);
    expect(guestLimitReached('gm-1', false)).toBe(true);
    expect(guestLimitReached('gm-2', false)).toBe(false);
  });
});

describe('注册好礼按钮什么时候出', () => {
  const p = (level: number, cleared: number, won?: boolean) => ({ level, score: 1, cleared, won });
  it('有关卡的游戏：过第 2、4、6 关', () => {
    const due = [1, 2, 3, 4, 5, 6].filter((n) => badgeDue('jet', 2, p(n, n, true), n));
    expect(due).toEqual([2, 4, 6]);
    expect(badgeDue('jet', 2, p(2, 1, false), 2)).toBe(false); // 第 2 关失败
    expect(badgeDue('jet', 2, p(2, 8, true), 1)).toBe(true); // 重玩旧关也算过关
  });
  it('不报输赢的游戏：按已通关数判断', () => {
    expect(badgeDue('match3', 2, p(4, 4), 1)).toBe(true);
    expect(badgeDue('match3', 2, p(4, 3), 1)).toBe(false);
  });
  it('没关卡的游戏：每玩完两局', () => {
    expect([1, 2, 3, 4].filter((n) => badgeDue('carrom', 2, p(0, 0), n))).toEqual([2, 4]);
  });
});
