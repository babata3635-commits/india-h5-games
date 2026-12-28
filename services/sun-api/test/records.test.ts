import { afterAll, beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import { dayStart, duePeriods, settleDue, weekStart } from '../src/leaderboard';
import { ADMIN, setup, type T } from './helpers';

let t: T;
beforeAll(async () => {
  t = await setup({ LEADERBOARD_CACHE_SEC: '0' });
});
afterAll(() => t.dispose());

let n = 0;
let ipN = 0;
const freshIp = () => `10.8.${Math.floor(ipN / 250)}.${ipN++ % 250}`;
const cid = () => `rec-${n++}-${Math.random().toString(36).slice(2, 10)}`;
type G = { userId: string; token: string };

async function registered(nickname: string): Promise<G> {
  const r = await t.call('POST', '/auth/password/register', {
    ip: freshIp(),
    body: { password: 'secret-pass-123' },
  });
  expect(r.status).toBe(200);
  const g = { userId: r.json.userId, token: r.json.token };
  await t.call('PUT', '/me', { token: g.token, body: { nickname, avatar: '🐯' } });
  return g;
}

/** 玩一局：开局 → 把开局时间往前挪（免得分数超过 game_limits）→ 结束 */
async function play(g: G, gameId: string, score: number, level: number) {
  const s = await t.call('POST', '/play/start', {
    token: g.token,
    ip: freshIp(),
    body: { gameId, clientPlayId: cid() },
  });
  expect(s.status).toBe(200);
  await t.db
    .prepare('UPDATE plays SET started_at = started_at - 600000 WHERE id = ?')
    .bind(s.json.playId)
    .run();
  const e = await t.call('POST', '/play/end', {
    token: g.token,
    body: { playId: s.json.playId, score, level },
  });
  expect(e.json.ok).toBe(true);
  return e.json;
}

describe('游戏记录榜', () => {
  it('列出 12 款游戏和排法', async () => {
    const r = await t.call('GET', '/records');
    expect(r.status).toBe(200);
    expect(r.json.games).toHaveLength(12);
    expect(r.json.games[0]).toEqual({ id: 'jet', by: 'score' });
    expect(r.json.games.find((g: { id: string }) => g.id === 'blocks')).toEqual({
      id: 'blocks',
      by: 'score',
    });
    expect(r.json.topN).toBe(10);
  });

  it('按最高关排，同关先达到的在前；游客、被封禁的不上榜；自己的名次', async () => {
    const a = await registered('Asha');
    const b = await registered('Bunty');
    const c = await registered('Chetan');
    await play(a, 'bazaar', 500, 7);
    await play(b, 'bazaar', 900, 9);
    await play(c, 'bazaar', 100, 7); // 和 Asha 同关但更晚
    // 低分局不会把最好成绩拉低
    await play(b, 'bazaar', 10, 2);
    const g = await t.guest();
    await play(g, 'bazaar', 999, 50);
    const banned = await registered('Bad');
    await play(banned, 'bazaar', 999, 60);
    await t.call('POST', `/admin/users/${banned.userId}/ban`, {
      token: ADMIN,
      body: { reason: 'cheat' },
    });

    const r = await t.call('GET', '/records/bazaar', { token: c.token });
    expect(r.status).toBe(200);
    expect(r.json.by).toBe('level');
    expect(r.json.top.map((e: { name: string; value: number }) => [e.name, e.value])).toEqual([
      ['Bunty', 9],
      ['Asha', 7],
      ['Chetan', 7],
    ]);
    expect(r.json.players).toBe(3);
    expect(r.json.top[0]).toMatchObject({
      rank: 1,
      playerId: expect.stringMatching(/^[1-9]\d{7}$/),
      avatar: '🐯',
      isMe: false,
    });
    expect(r.json.top[2].isMe).toBe(true);
    expect(r.json.me).toEqual({ rank: 3, value: 7, registered: true });
    expect(JSON.stringify(r.json)).not.toContain('u_');

    // 游客：有自己的成绩，没有名次
    const gr = await t.call('GET', '/records/bazaar', { token: g.token });
    expect(gr.json.me).toEqual({ rank: null, value: 50, registered: false });
    // 不登录：没有 me
    expect((await t.call('GET', '/records/bazaar')).json.me).toBeNull();
  });

  it('按最高分排的游戏；名次在前 N 名之外也能算出来', async () => {
    await t.call('PUT', '/admin/settings/records', {
      token: ADMIN,
      body: { games: [{ id: 'blocks', by: 'score' }], topN: 3 },
    });
    const players = [];
    for (let i = 0; i < 5; i++) {
      const g = await registered(`S${i}`);
      await play(g, 'blocks', (i + 1) * 1000, 1);
      players.push(g);
    }
    const r = await t.call('GET', '/records/blocks', { token: players[0]!.token });
    expect(r.json.top.map((e: { name: string }) => e.name)).toEqual(['S4', 'S3', 'S2']);
    expect(r.json.me).toEqual({ rank: 5, value: 1000, registered: true });
    // 不在榜单里的游戏
    expect((await t.call('GET', '/records/jet')).status).toBe(404);
    // 配置校验
    const bad = await t.call('PUT', '/admin/settings/records', {
      token: ADMIN,
      body: { games: [{ id: 'jet', by: 'speed' }] },
    });
    expect(bad.status).toBe(400);
    await t.db.prepare(`DELETE FROM app_settings WHERE key = 'records'`).run();
  });

  it('超出上限的分数不记成绩', async () => {
    const g = await registered('Honest');
    const s = await t.call('POST', '/play/start', {
      token: g.token,
      ip: freshIp(),
      body: { gameId: 'kancha', clientPlayId: cid() },
    });
    // 刚开局就报 999 关：超过 game_limits，不记
    const e = await t.call('POST', '/play/end', {
      token: g.token,
      body: { playId: s.json.playId, score: 10_000_000, level: 5000 },
    });
    expect(e.json.ok).toBe(false);
    const r = await t.call('GET', '/records/kancha', { token: g.token });
    expect(r.json.me).toEqual({ rank: null, value: 0, registered: true });
  });
});

describe('关卡封顶（闯关游戏改 100 关）', () => {
  it('封顶后超过的记录按封顶值显示，同样封顶的先达到的在前；不改数据，去掉封顶就恢复', async () => {
    const { LEVEL_CAPS } = await import('../src/settings');
    // 线上 kancha 已封顶：先拿掉，测"加上前后"的差别，测完放回去
    const live = LEVEL_CAPS.kancha!;
    expect(live).toBe(100);
    delete LEVEL_CAPS.kancha;
    onTestFinished(() => {
      LEVEL_CAPS.kancha = live;
    });
    const a = await registered('Old300');
    const b = await registered('New100');
    const c = await registered('Mid60');
    await play(a, 'kancha', 100, 300);
    await play(b, 'kancha', 100, 100);
    await play(c, 'kancha', 100, 60);
    const before = await t.call('GET', '/records/kancha', { token: a.token });
    expect(before.json.top.map((e: { value: number }) => e.value)).toEqual([300, 100, 60]);

    LEVEL_CAPS.kancha = 100;
    try {
      const r = await t.call('GET', '/records/kancha', { token: a.token });
      expect(r.json.top.map((e: { name: string; value: number }) => [e.name, e.value])).toEqual([
        ['Old300', 100],
        ['New100', 100],
        ['Mid60', 60],
      ]);
      expect(r.json.me).toEqual({ rank: 1, value: 100, registered: true });
      const rb = await t.call('GET', '/records/kancha', { token: b.token });
      expect(rb.json.me).toEqual({ rank: 2, value: 100, registered: true });
      // 虚拟玩家也不超过封顶值
      const { recordBots } = await import('../src/hype');
      const bots = recordBots(
        { recordBots: 10, recordTopLevel: 999 },
        { id: 'kancha', by: 'level' },
        Date.now(),
      );
      for (const bot of bots) expect(bot.value).toBeLessThanOrEqual(100);
      // 不按关卡排的榜不受影响
      LEVEL_CAPS.jet = 5;
      const jet = await t.call('GET', '/records/jet');
      expect(jet.status).toBe(200);
    } finally {
      delete LEVEL_CAPS.kancha;
      delete LEVEL_CAPS.jet;
    }
    const row = await t.db
      .prepare(`SELECT best_level FROM game_bests WHERE user_id = ? AND game_id = 'kancha'`)
      .bind(a.userId)
      .first<{ best_level: number }>();
    expect(row?.best_level).toBe(300);
    const after = await t.call('GET', '/records/kancha', { token: a.token });
    expect(after.json.top[0].value).toBe(300);
  });
});

describe('缓存', () => {
  it('刚破纪录时，自己的成绩和榜单立刻是新的（不等 60 秒缓存）', async () => {
    const env = { LEADERBOARD_CACHE_SEC: '60' };
    const g = await registered('Fresh');
    await play(g, 'qila', 100, 3);
    const before = await t.call('GET', '/records/qila', { token: g.token, env });
    expect(before.json.me).toMatchObject({ rank: 1, value: 3 });
    await play(g, 'qila', 100, 8);
    const after = await t.call('GET', '/records/qila', { token: g.token, env });
    expect(after.json.me).toMatchObject({ rank: 1, value: 8 });
    expect(after.json.top[0]).toMatchObject({ value: 8, isMe: true });
  });
});

describe('消耗榜停止', () => {
  const DAY = 86_400_000;
  // 2026-12-23 周三（印度时间）结束时停
  const stopAt = dayStart(Date.UTC(2026, 11, 23, 6)) + DAY;

  it('到点前照常结算上一期；到点后只剩最后一期（周榜提前收尾），之后不再结算', () => {
    const before = Date.UTC(2026, 11, 23, 6);
    expect(duePeriods(before, stopAt)).toEqual(duePeriods(before, 0));
    const after = stopAt + 5 * 60_000;
    const due = duePeriods(after, stopAt);
    expect(due).toContainEqual({ period: 'day', start: stopAt - DAY });
    expect(due).toContainEqual({ period: 'week', start: weekStart(stopAt - 1), end: stopAt });
    // 一周以后：还是同样几期（都已结算过，不会再发新的）
    const later = duePeriods(stopAt + 9 * DAY, stopAt);
    expect(later.filter((d) => d.start >= stopAt)).toEqual([]);
  });

  it('最后一期周榜只算到停止时间，发一次奖', async () => {
    const realStop = dayStart(Date.now()); // 今天 0 点停（已经过了）
    await t.db.prepare(`DELETE FROM leaderboard_settlements`).run();
    await t.call('PUT', '/admin/settings/records', {
      token: ADMIN,
      body: { spendStopAt: realStop },
    });
    const g = await registered('Spender');
    // 停止前的消耗算，停止后的不算
    const add = (amount: number, at: number) =>
      t.db
        .prepare(
          `INSERT INTO ledger (user_id, type, amount, balance_after, ref, created_at) VALUES (?, 'spend', ?, 0, ?, ?)`,
        )
        .bind(g.userId, amount, `x-${Math.random()}`, at)
        .run();
    await add(-200_000, realStop - 1000);
    await add(-9_000_000, realStop + 1000);
    const r = await settleDue(t.env, Date.now());
    const week = r.find((x) => x.period === 'week' && x.start === weekStart(realStop - 1));
    expect(week?.settled).toBe(true);
    const rows = await t.db
      .prepare(
        `SELECT period, spent, amount FROM leaderboard_rewards WHERE user_id = ? ORDER BY period`,
      )
      .bind(g.userId)
      .all<{ period: string; spent: number }>();
    expect(rows.results.map((x) => [x.period, x.spent])).toEqual([
      ['day', 200_000],
      ['week', 200_000],
    ]);
    const end = await t.db
      .prepare(
        `SELECT period_end FROM leaderboard_settlements WHERE period = 'week' AND period_start = ?`,
      )
      .bind(weekStart(realStop - 1))
      .first<{ period_end: number }>();
    expect(end?.period_end).toBe(realStop);
    // 再跑一次不重复发
    expect((await settleDue(t.env, Date.now())).every((x) => !x.settled)).toBe(true);
    await t.db.prepare(`DELETE FROM app_settings WHERE key = 'records'`).run();
  });
});

describe('记录榜人气（虚拟玩家）', () => {
  it('打开后混进榜单、自己的名次跟着变；资料卡能开、不收好友；关掉就没了', async () => {
    const me = await registered('RealBest');
    await play(me, 'bagh', 10, 1);
    const before = (await t.call('GET', '/records/bagh', { token: me.token })).json;
    expect(before.top.every((e: { playerId: string }) => !e.playerId.startsWith('999'))).toBe(true);
    const put = await t.call('PUT', '/admin/settings/hype', {
      token: ADMIN,
      body: { records: true, recordBots: 8, recordTopLevel: 120 },
    });
    expect(put.status).toBe(200);
    const on = (await t.call('GET', '/records/bagh', { token: me.token })).json;
    const bots = on.top.filter((e: { playerId: string }) => e.playerId.startsWith('999'));
    expect(bots).toHaveLength(8);
    expect(on.players).toBe(before.players + 8);
    expect(on.top.map((e: { rank: number }) => e.rank)).toEqual(
      on.top.map((_: unknown, i: number) => i + 1),
    );
    const mine = on.top.find((e: { isMe: boolean }) => e.isMe);
    expect(on.me.rank).toBe(mine.rank);
    expect(on.me.rank).toBeGreaterThan(before.me.rank);
    const card = await t.call('GET', `/players/${bots[0].playerId}`, { token: me.token });
    expect(card.json).toMatchObject({ name: bots[0].name, relation: 'closed' });
    const req = { token: me.token, body: { code: bots[0].playerId } };
    expect((await t.call('POST', '/friends/request', req)).status).toBe(404);
    await t.call('PUT', '/admin/settings/hype', { token: ADMIN, body: { records: false } });
    expect((await t.call('GET', '/records/bagh', { token: me.token })).json.me.rank).toBe(
      before.me.rank,
    );
    expect((await t.call('GET', `/players/${bots[0].playerId}`, { token: me.token })).status).toBe(
      404,
    );
    await t.db.prepare(`DELETE FROM app_settings WHERE key = 'hype'`).run();
  });

  it('成绩只涨不跌，不超过游戏上限', async () => {
    const { recordBots } = await import('../src/hype');
    const h = { recordBots: 10, recordTopLevel: 120 };
    const caps: Record<string, number> = { carrom: 12, shaadi: 7, bhoot: 30, jet: 120 };
    for (const [id, cap] of Object.entries(caps)) {
      let prev = new Map<string, number>();
      for (const day of [0, 1, 10, 45, 400]) {
        const now = Date.UTC(2026, 11, 23) + day * 86_400_000;
        const bots = recordBots(h, { id, by: 'level' }, now);
        for (const b of bots) {
          expect(b.value).toBeLessThanOrEqual(cap);
          expect(b.value).toBeGreaterThanOrEqual(prev.get(b.playerId) ?? 1);
        }
        prev = new Map(bots.map((b) => [b.playerId, b.value]));
        expect(prev.size).toBe(10);
      }
    }
  });
});

describe('最快用时（克朗棋、赛车）', () => {
  /** 结束一局并报用时；minutes = 服务端看到的整局时长 */
  async function timed(g: G, timeMs: number | undefined, minutes = 20, gameId = 'carrom') {
    const s = await t.call('POST', '/play/start', {
      token: g.token,
      ip: freshIp(),
      body: { gameId, clientPlayId: cid() },
    });
    await t.db
      .prepare('UPDATE plays SET started_at = started_at - ? WHERE id = ?')
      .bind(minutes * 60_000, s.json.playId)
      .run();
    const e = await t.call('POST', '/play/end', {
      token: g.token,
      body: { playId: s.json.playId, score: 100, level: 2, timeMs },
    });
    expect(e.status).toBe(200);
    return e.json;
  }

  it('用时短的在前；没报用时的不上榜；只有更快才算破纪录；自己的名次', async () => {
    const a = await registered('Fast');
    const b = await registered('Slow');
    const c = await registered('NoTime');
    await timed(b, 300_000);
    await timed(a, 400_000);
    expect((await timed(a, 200_000)).best).toMatchObject({ time: 200_000, newBest: true });
    expect((await timed(a, 250_000)).best).toMatchObject({ time: 200_000, newBest: false });
    await timed(c, undefined);
    const r = (await t.call('GET', '/records/carrom', { token: b.token })).json;
    expect(r.by).toBe('time');
    expect(r.top.map((e: { name: string; value: number }) => [e.name, e.value])).toEqual([
      ['Fast', 200_000],
      ['Slow', 300_000],
    ]);
    expect(r.me).toMatchObject({ rank: 2, value: 300_000 });
    const none = (await t.call('GET', '/records/carrom', { token: c.token })).json;
    expect(none.me).toMatchObject({ rank: null, value: 0 });
  });

  it('赛车第 1 关的用时能上榜', async () => {
    const g = await registered('Rider');
    expect((await timed(g, 57_420, 3, 'sadak')).best).toMatchObject({ time: 57_420 });
    const r = (await t.call('GET', '/records/sadak')).json;
    expect(r).toMatchObject({ by: 'time' });
    expect(r.top[0]).toMatchObject({ name: 'Rider', value: 57_420 });
  });

  it('离谱的用时不记：太短、比整局还长；不比用时的游戏也不记', async () => {
    const g = await registered('Odd');
    expect((await timed(g, 5_000)).best.time).toBeNull();
    expect((await timed(g, 300_000, 2)).best.time).toBeNull();
    expect((await timed(g, 300_000, 20, 'jet')).best.time).toBeNull();
  });

  it('虚拟玩家也按用时排，越来越快；后台只让会报用时的游戏选 time', async () => {
    const { recordBots } = await import('../src/hype');
    const h = { recordBots: 8, recordTopLevel: 120 };
    let prev = new Map<string, number>();
    for (const day of [0, 10, 45, 400]) {
      const now = Date.UTC(2026, 11, 23) + day * 86_400_000;
      const bots = recordBots(h, { id: 'carrom', by: 'time' }, now);
      const v = bots.map((b) => b.value);
      expect([...v].sort((x, y) => x - y)).toEqual(v);
      expect(v[0]).toBeGreaterThan(200_000);
      const laps = recordBots(h, { id: 'sadak', by: 'time' }, now).map((b) => b.value);
      expect(laps[0]).toBeGreaterThan(57_000);
      expect(laps.at(-1)).toBeLessThan(100_000);
      for (const b of bots) expect(b.value).toBeLessThanOrEqual(prev.get(b.playerId) ?? Infinity);
      prev = new Map(bots.map((b) => [b.playerId, b.value]));
    }
    const put = await t.call('PUT', '/admin/settings/records', {
      token: ADMIN,
      body: { games: [{ id: 'jet', by: 'time' }] },
    });
    expect(put.status).toBe(400);
  });
});
