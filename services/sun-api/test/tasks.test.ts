import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { networkOf } from '../src/tasks';
import { ADMIN, setup, type T } from './helpers';

let t: T;
beforeAll(async () => {
  t = await setup();
});
afterAll(() => t.dispose());

let ipN = 0;
const freshIp = () => `10.7.${Math.floor(ipN / 250)}.${ipN++ % 250}`;
let devN = 0;
const freshDev = () => `${(devN++).toString(16).padStart(4, '0')}${'ab'.repeat(14)}`;
let n = 0;
const cid = () => `task-play-${n++}-${Math.random().toString(36).slice(2, 10)}`;

type G = { userId: string; token: string };

async function registered(ip = freshIp()): Promise<G> {
  const r = await t.call('POST', '/auth/password/register', {
    ip,
    body: { password: 'secret-pass-123' },
  });
  expect(r.status).toBe(200);
  return { userId: r.json.userId, token: r.json.token };
}
/** 游客升级成注册账号（同一个 userId） */
const upgrade = async (g: G, ip = freshIp()): Promise<G> => {
  const r = await t.call('POST', '/auth/password/register', {
    ip,
    token: g.token,
    body: { password: 'secret-pass-123' },
  });
  expect(r.status).toBe(200);
  expect(r.json.userId).toBe(g.userId);
  return { userId: r.json.userId, token: r.json.token };
};
const tasks = (g: G, ip = freshIp(), dev?: string) =>
  t.call('GET', `/tasks${dev ? `?dev=${dev}` : ''}`, { token: g.token, ip });
const putTasks = (patch: Record<string, unknown>) =>
  t.call('PUT', '/admin/settings/tasks', { token: ADMIN, body: patch });
const VIDEOS = [
  { id: 'ep1', url: 'https://video.example.com/a.mp4', title: 'Drama A' },
  {
    id: 'ep2',
    url: 'https://video.example.com/b.mp4',
    title: 'Drama B',
    link: 'https://example.com/b',
  },
];
const ageWatch = (id: string, sec: number) =>
  t.db
    .prepare('UPDATE task_watches SET started_at = started_at - ? WHERE id = ?')
    .bind(sec * 1000, id)
    .run();
async function play(g: G, times: number) {
  for (let i = 0; i < times; i++) {
    const r = await t.call('POST', '/play/start', {
      token: g.token,
      body: { gameId: 'jet', clientPlayId: cid() },
    });
    expect(r.status).toBe(200);
    const e = await t.call('POST', '/play/end', {
      token: g.token,
      body: { playId: r.json.playId, score: 10, level: 1 },
    });
    expect(e.status).toBe(200);
  }
}

beforeEach(async () => {
  await t.db.prepare(`DELETE FROM app_settings WHERE key = 'tasks'`).run();
});

describe('任务列表', () => {
  it('游客：每日登录、邀请都要先注册；视频没配时不显示', async () => {
    const g = await t.guest();
    const r = await tasks(g);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({
      registered: false,
      daily: { amount: 10_000, claimable: false },
      video: { enabled: false, longReward: null, perDay: 30, minSec: 30, allowed: false },
      invite: { enabled: true, reward: 50_000, code: null, minPlays: 3 },
      register: { done: false },
      claimable: 0,
    });
  });

  it('注册账号：每日登录可领、邀请码是玩家 ID，领完数字跟着变', async () => {
    await putTasks({ videos: VIDEOS });
    const g = await registered();
    const r = await tasks(g);
    expect(r.json.daily.claimable).toBe(true);
    expect(r.json.video).toMatchObject({ enabled: true, allowed: true, done: 0 });
    expect(r.json.invite.code).toMatch(/^[1-9]\d{7}$/);
    expect(r.json.claimable).toBe(1);
    const c = await t.call('POST', '/tasks/daily/claim', { token: g.token });
    expect(c.json).toMatchObject({ granted: true, amount: 10_000 });
    expect((await tasks(g)).json.claimable).toBe(0);
  });

  it('后台校验视频地址必须是 https', async () => {
    const r = await putTasks({ videos: [{ url: 'http://x.com/a.mp4' }] });
    expect(r.status).toBe(400);
  });
});

describe('看视频', () => {
  const startV = (g: G, videoId?: string) =>
    t.call('POST', '/tasks/video/start', { token: g.token, body: { videoId } });
  const claimV = (g: G, watchId: string) =>
    t.call('POST', '/tasks/video/claim', { token: g.token, body: { watchId } });
  const goal = (g: G, count: number) =>
    t.call('POST', '/tasks/video/goal', { token: g.token, body: { count } });
  async function watch(g: G, times: number) {
    for (let i = 0; i < times; i++) {
      const s = await startV(g);
      await ageWatch(s.json.watchId, 31);
      expect((await claimV(g, s.json.watchId)).json.granted).toBe(true);
    }
  }

  it('满 30 秒才能领，轮着放不同视频，新开的顶掉没领的', async () => {
    await putTasks({ videos: VIDEOS });
    const g = await registered();
    const s1 = await startV(g);
    expect(s1.json).toMatchObject({ minSec: 30, reward: 20_000, video: { id: 'ep1' } });
    expect((await claimV(g, s1.json.watchId)).json).toMatchObject({ reason: 'too_soon' });
    await ageWatch(s1.json.watchId, 30);
    expect((await claimV(g, s1.json.watchId)).json).toMatchObject({
      granted: true,
      amount: 20_000,
      done: 1,
      perDay: 30,
    });
    expect((await claimV(g, s1.json.watchId)).json).toMatchObject({ reason: 'already' });
    const s2 = await startV(g);
    expect(s2.json.video.id).toBe('ep2');
    await startV(g);
    await ageWatch(s2.json.watchId, 31);
    expect((await claimV(g, s2.json.watchId)).status).toBe(404);
  });

  it('10 秒、15 秒的短视频看完给 1 万', async () => {
    await putTasks({
      videos: [
        { ...VIDEOS[0], id: 's10', sec: 10 },
        { ...VIDEOS[0], id: 's15', sec: 15 },
        { ...VIDEOS[0], id: 'l60', sec: 60 },
      ],
    });
    const g = await registered();
    expect((await tasks(g)).json.video).toMatchObject({ longReward: 20_000, shortReward: 10_000 });
    expect((await startV(g, 's10')).json).toMatchObject({ minSec: 10, reward: 10_000 });
    expect((await startV(g, 'l60')).json).toMatchObject({ minSec: 30, reward: 20_000 });
    const s = await startV(g, 's15');
    await ageWatch(s.json.watchId, 10);
    expect((await claimV(g, s.json.watchId)).json).toMatchObject({ reason: 'too_soon' });
    await ageWatch(s.json.watchId, 5);
    expect((await claimV(g, s.json.watchId)).json).toMatchObject({ amount: 10_000 });
  });

  it('看满 5 次另得 5 万、10 次另得 10 万，每档每天领一次', async () => {
    await putTasks({ videos: VIDEOS });
    const g = await registered();
    await watch(g, 4);
    expect((await goal(g, 5)).json).toMatchObject({ granted: false, reason: 'not_yet' });
    await t.call('POST', '/tasks/daily/claim', { token: g.token });
    expect((await tasks(g)).json.claimable).toBe(0);
    await watch(g, 1);
    let l = (await tasks(g)).json;
    expect(l.claimable).toBe(1);
    expect(l.video.goals).toEqual([
      { count: 5, reward: 50_000, claimed: false, ready: true },
      { count: 10, reward: 100_000, claimed: false, ready: false },
    ]);
    const rs = await Promise.all([goal(g, 5), goal(g, 5), goal(g, 5)]);
    expect(rs.filter((r) => r.json.granted)).toHaveLength(1);
    l = (await tasks(g)).json;
    expect(l.claimable).toBe(0);
    expect(l.video).toMatchObject({ done: 5, goals: [{ claimed: true }, { ready: false }] });
    await watch(g, 5);
    expect((await goal(g, 10)).json).toMatchObject({ granted: true, amount: 100_000 });
    expect((await goal(g, 7)).status).toBe(404);
    // 10 次 × 2 万 + 5 万 + 10 万 + 每日登录 1 万
    expect((await t.call('GET', '/wallet', { token: g.token })).json.balance).toBe(360_000);
  });

  it('每天最多 30 次，第二天重置', async () => {
    await putTasks({ videos: VIDEOS });
    const g = await registered();
    await watch(g, 30);
    const over = await startV(g);
    expect(over.status).toBe(429);
    expect(over.json.error).toBe('DAILY_LIMIT');
    const { taskList, startVideo } = await import('../src/tasks');
    const tomorrow = Date.now() + 86_400_000;
    const l = await taskList(t.env, g.userId, tomorrow);
    expect(l.video).toMatchObject({ done: 0, goals: [{ claimed: false, ready: false }, {}] });
    expect((await startVideo(t.env, g.userId, undefined, tomorrow)).done).toBe(0);
  });

  it('达标档位不能超过每天次数', async () => {
    const r = await putTasks({ videoPerDay: 3 });
    expect(r.status).toBe(400);
    const ok = await putTasks({ videoPerDay: 3, videoGoals: [{ count: 3, reward: 1000 }] });
    expect(ok.status).toBe(200);
  });

  it('同一次观看并发领多遍，只发一次', async () => {
    await putTasks({ videos: VIDEOS });
    const g = await registered();
    const s = await t.call('POST', '/tasks/video/start', { token: g.token, body: {} });
    await ageWatch(s.json.watchId, 31);
    const rs = await Promise.all(
      Array.from({ length: 5 }, () =>
        t.call('POST', '/tasks/video/claim', {
          token: g.token,
          body: { watchId: s.json.watchId },
        }),
      ),
    );
    expect(rs.filter((r) => r.json.granted)).toHaveLength(1);
    expect((await t.call('GET', '/wallet', { token: g.token })).json.balance).toBe(20_000);
  });

  it('IPv6 按前 64 位比对', () => {
    expect(networkOf('2401:4900:1c2a:0b3d:1:2:3:4')).toBe(networkOf('2401:4900:1c2a:b3d::9'));
    expect(networkOf('2401:4900::1')).not.toBe(networkOf('2401:4901::1'));
    expect(networkOf('1.2.3.4')).toBe('1.2.3.4');
  });

  it('游客默认不能看视频领奖', async () => {
    await putTasks({ videos: VIDEOS });
    const g = await t.guest();
    const r = await t.call('POST', '/tasks/video/start', { token: g.token, body: {} });
    expect(r.status).toBe(403);
  });

  it('没看完就关掉，下次换下一条；看完一圈再从头', async () => {
    await putTasks({ videos: VIDEOS });
    const g = await registered();
    const ids: string[] = [];
    for (let i = 0; i < VIDEOS.length * 2; i++) ids.push((await startV(g)).json.video.id);
    const once = VIDEOS.map((v) => v.id);
    expect(ids).toEqual([...once, ...once]);
  });

  it('单条每人每天的上限：到了就不再放，都到了当天结束', async () => {
    await putTasks({
      videos: [
        { ...VIDEOS[0], perUser: 1 },
        { ...VIDEOS[1], perUser: 2 },
      ],
    });
    const g = await registered();
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const s = await startV(g);
      ids.push(s.json.video.id);
      expect(s.json.perDay).toBe(3);
      await ageWatch(s.json.watchId, 31);
      expect((await claimV(g, s.json.watchId)).json).toMatchObject({ done: i + 1, perDay: 3 });
    }
    expect(ids).toEqual(['ep1', 'ep2', 'ep2']);
    expect((await startV(g)).status).toBe(429);
    const list = await t.call('GET', '/tasks', { token: g.token });
    expect(list.json.video).toMatchObject({ done: 3, perDay: 3 });
  });

  it('skip 里的视频不挑，全被跳过时返回 404', async () => {
    await putTasks({ videos: VIDEOS });
    const g = await registered();
    const go = (skip: unknown) =>
      t.call('POST', '/tasks/video/start', { token: g.token, body: { skip } });
    const first = (await go([])).json.video.id as string;
    const second = (await go([first])).json.video.id as string;
    expect(second).not.toBe(first);
    const all = VIDEOS.map((v: { id: string }) => v.id);
    expect((await go(all)).status).toBe(404);
    expect((await go('x')).status).toBe(400);
  });

  it('别人的 watchId 领不了', async () => {
    await putTasks({ videos: VIDEOS });
    const a = await registered();
    const b = await registered();
    const s = await t.call('POST', '/tasks/video/start', { token: a.token, body: {} });
    await ageWatch(s.json.watchId, 31);
    const r = await t.call('POST', '/tasks/video/claim', {
      token: b.token,
      body: { watchId: s.json.watchId },
    });
    expect(r.status).toBe(404);
  });
});

describe('邀请好友', () => {
  it('被邀请人注册并玩满 3 局后，邀请人领 5 万', async () => {
    const inviter = await registered();
    const code = (await tasks(inviter, freshIp(), freshDev())).json.invite.code as string;

    const g = await t.guest();
    const b = await t.call('POST', '/tasks/invite/bind', {
      token: g.token,
      ip: freshIp(),
      body: { code, dev: freshDev() },
    });
    expect(b.json).toEqual({ bound: true });
    // 只能绑一次
    const b2 = await t.call('POST', '/tasks/invite/bind', {
      token: g.token,
      ip: freshIp(),
      body: { code },
    });
    expect(b2.json).toMatchObject({ bound: false, reason: 'already' });

    let l = (await tasks(inviter)).json.invite;
    expect(l).toMatchObject({ ready: 0, pending: 1 });
    expect(l.friends[0]).toMatchObject({ status: 'pending', registered: false, plays: 0 });

    const friend = await upgrade(g);
    await play(friend, 3);
    l = (await tasks(inviter)).json;
    expect(l.invite).toMatchObject({ ready: 1, pending: 0 });
    expect(l.claimable).toBeGreaterThanOrEqual(1);

    const c = await t.call('POST', '/tasks/invite/claim', { token: inviter.token, ip: freshIp() });
    expect(c.json).toMatchObject({ granted: 1, amount: 50_000, rejected: 0 });
    const c2 = await t.call('POST', '/tasks/invite/claim', { token: inviter.token, ip: freshIp() });
    expect(c2.json).toMatchObject({ granted: 0 });
    l = (await tasks(inviter)).json.invite;
    expect(l).toMatchObject({ ready: 0, paid: 1 });
    expect(l.friends[0].status).toBe('paid');
  });

  it('默认不查同 IP：共用网络、不同设备的好友照常发', async () => {
    const ip = freshIp();
    const inviter = await registered();
    const code = (await tasks(inviter, ip, freshDev())).json.invite.code;
    const g = await t.guest();
    await t.call('POST', '/tasks/invite/bind', {
      token: g.token,
      ip,
      body: { code, dev: freshDev() },
    });
    await play(await upgrade(g), 3);
    const c = await t.call('POST', '/tasks/invite/claim', { token: inviter.token, ip });
    expect(c.json).toMatchObject({ granted: 1, amount: 50_000, rejected: 0 });
  });

  it('后台打开同 IP 检查后，同 IP 的不算，作废后不再出现', async () => {
    await putTasks({ inviteBlockSameIp: true });
    const ip = freshIp();
    const inviter = await registered();
    const code = (await tasks(inviter, ip)).json.invite.code;
    const g = await t.guest();
    await t.call('POST', '/tasks/invite/bind', { token: g.token, ip, body: { code } });
    const friend = await upgrade(g);
    await play(friend, 3);
    const c = await t.call('POST', '/tasks/invite/claim', { token: inviter.token, ip: freshIp() });
    expect(c.json).toMatchObject({ granted: 0, rejected: 1 });
    const l = (await tasks(inviter)).json.invite;
    expect(l.friends[0].status).toBe('rejected');
    expect(l.ready).toBe(0);
  });

  it('同设备的不算', async () => {
    const dev = freshDev();
    const inviter = await registered();
    const code = (await tasks(inviter, freshIp(), dev)).json.invite.code;
    const g = await t.guest();
    await t.call('POST', '/tasks/invite/bind', {
      token: g.token,
      ip: freshIp(),
      body: { code, dev },
    });
    const friend = await upgrade(g);
    await play(friend, 3);
    const c = await t.call('POST', '/tasks/invite/claim', { token: inviter.token, ip: freshIp() });
    expect(c.json).toMatchObject({ granted: 0, rejected: 1 });
  });

  it('自己、老账号、游客邀请码都不能绑', async () => {
    const inviter = await registered();
    const code = (await tasks(inviter)).json.invite.code;
    const self = await t.call('POST', '/tasks/invite/bind', {
      token: inviter.token,
      body: { code },
    });
    expect(self.json).toMatchObject({ bound: false, reason: 'self' });

    const old = await t.guest();
    await t.db
      .prepare('UPDATE users SET created_at = created_at - ? WHERE id = ?')
      .bind(73 * 3600_000, old.userId)
      .run();
    const r = await t.call('POST', '/tasks/invite/bind', { token: old.token, body: { code } });
    expect(r.json).toMatchObject({ bound: false, reason: 'too_old' });

    const guestInviter = await t.guest();
    const gp = await t.call('GET', '/me', { token: guestInviter.token });
    const g2 = await t.guest();
    const r2 = await t.call('POST', '/tasks/invite/bind', {
      token: g2.token,
      body: { code: gp.json.playerId },
    });
    expect(r2.json).toMatchObject({ bound: false, reason: 'unknown' });
  });

  it('每天最多领 5 个，多的留到明天', async () => {
    await putTasks({ invitePerDay: 2, inviteMinPlays: 0 });
    const inviter = await registered();
    const code = (await tasks(inviter)).json.invite.code;
    for (let i = 0; i < 3; i++) {
      const g = await t.guest();
      await t.call('POST', '/tasks/invite/bind', { token: g.token, ip: freshIp(), body: { code } });
      await upgrade(g);
    }
    const c = await t.call('POST', '/tasks/invite/claim', { token: inviter.token, ip: freshIp() });
    expect(c.json).toMatchObject({ granted: 2, amount: 100_000, waiting: 1 });
    const l = (await tasks(inviter)).json;
    expect(l.invite).toMatchObject({ ready: 1, todayLeft: 0 });
  });
});
