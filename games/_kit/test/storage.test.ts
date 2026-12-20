import { beforeEach, describe, expect, it } from 'vitest';
import { loadJSON, saveJSON, saveScope } from '../src/storage';

const mem = new Map<string, string>();
beforeEach(() => {
  mem.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  };
});

describe('存档按账号分开', () => {
  it('不同账号的关卡进度互不影响，换回原账号进度还在', () => {
    mem.set('k24_sun_token', 'v2.u_alice.123.sid.sig');
    expect(saveScope()).toBe('u_alice');
    saveJSON('match3:progress', { unlocked: 7 });
    expect(loadJSON('match3:progress', { unlocked: 1 })).toEqual({ unlocked: 7 });

    // 新注册的账号：从第 1 关开始
    mem.set('k24_sun_token', 'v1.u_bob.456.sig');
    expect(loadJSON('match3:progress', { unlocked: 1 })).toEqual({ unlocked: 1 });
    saveJSON('match3:progress', { unlocked: 2 });

    mem.set('k24_sun_token', 'v2.u_alice.789.sid2.sig');
    expect(loadJSON('match3:progress', { unlocked: 1 })).toEqual({ unlocked: 7 });
  });

  it('旧版不分账号的存档不会被任何账号读到', () => {
    mem.set('match3:progress', JSON.stringify({ unlocked: 30 }));
    mem.set('k24_sun_token', 'v1.u_new.1.sig');
    expect(loadJSON('match3:progress', { unlocked: 1 })).toEqual({ unlocked: 1 });
  });

  it('本地钱包用 k24_session；什么都没有时是 anon', () => {
    expect(saveScope()).toBe('anon');
    mem.set('k24_session', 'U123');
    expect(saveScope()).toBe('U123');
  });
});
