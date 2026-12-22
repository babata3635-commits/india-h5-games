// 用引擎组的 HttpWallet（大厅实际用的客户端）直接打 sun-api，确认两边约定一致。
import { afterAll, beforeAll, expect, it } from 'vitest';
import { HttpWallet, WalletError, findPrice } from '@khelo/sun-sdk';
import { setup, type T } from './helpers';

let t: T;
beforeAll(async () => {
  t = await setup();
});
afterAll(() => t.dispose());

const wallet = (deviceId: string) =>
  new HttpWallet({
    baseUrl: 'http://api.test',
    deviceId,
    fetchImpl: ((url: string, init: RequestInit) =>
      t.app.request(url, init, t.env)) as typeof fetch,
  });

it('HttpWallet 走通：登录 → 兑换 → 查价 → 扣费 → 结算', async () => {
  const w = wallet('contract-device-0123456789');
  const { userId } = await w.login();
  expect(userId).toMatch(/^u_/);
  expect(await w.getWallet()).toMatchObject({ balance: 0, stars: 0, vip: null });

  const { keys } = await t.mintKeys(1, 100_000);
  expect(await w.redeem(keys[0]!)).toMatchObject({
    credited: 100_000,
    vipBonus: 0,
    balance: 100_000,
  });

  const prices = await w.getPrices('sun-runner');
  expect(findPrice(prices, 'revive', 3)).toBe(5000);

  const { sessionId } = await w.startSession('sun-runner');
  const req = {
    gameId: 'sun-runner',
    item: 'revive' as const,
    level: 3,
    clientOrderId: 'sun-runner-1-abcdef',
  };
  const s1 = await w.spend(req);
  const s2 = await w.spend(req);
  expect(s1.balance).toBe(95_000);
  expect(s2).toMatchObject({ orderId: s1.orderId, ticket: s1.ticket, balance: 95_000 });
  expect(
    await w.endSession({ sessionId, score: 10, level: 3, tickets: [s1.ticket] }),
  ).toMatchObject({
    ok: true,
  });
});

it('HttpWallet 能认出约定里的错误码', async () => {
  const w = wallet('contract-device-9876543210');
  const code = async (p: Promise<unknown>) =>
    p.then(
      () => 'no error',
      (e) => (e instanceof WalletError ? e.code : String(e)),
    );
  const { keys } = await t.mintKeys(1, 100);
  await wallet('contract-device-someone-else').redeem(keys[0]!);
  expect(await code(w.redeem(keys[0]!))).toBe('KEY_USED');
  expect(await code(w.redeem('KH100-FAKE'))).toBe('KEY_INVALID');
  expect(
    await code(
      w.spend({ gameId: 'sun-runner', item: 'revive', clientOrderId: 'sun-runner-2-abcdef' }),
    ),
  ).toBe('INSUFFICIENT');
  for (let i = 0; i < 4; i++) await code(w.redeem('0000-0000-000' + i));
  expect(await code(w.redeem('0000-0000-0009'))).toBe('RATE_LIMITED');
});

it('HttpWallet.round 走通竞猜：配置 → 开局 → 走一步 → 当前局', async () => {
  const w = wallet('contract-device-rounds-0123');
  await w.login();
  const { keys } = await t.mintKeys(1, 50_000);
  await w.redeem(keys[0]!);
  const cfg = await w.round({ op: 'config', gameId: 'hilo' });
  expect(cfg.op === 'config' && cfg.info).toMatchObject({ gameId: 'hilo', cashOut: false });
  const s = await w.round({
    op: 'start',
    gameId: 'hilo',
    clientRoundId: 'contract-r-0001',
    params: { stake: 500 },
  });
  if (s.op !== 'start') throw new Error('bad op');
  expect(s.round.balance).toBe(49_500);
  const a = await w.round({
    op: 'act',
    gameId: 'hilo',
    roundId: s.round.roundId,
    actionId: 'contract-a-0001',
    seq: 0,
    action: { type: 'skip' },
  });
  expect(a.op === 'act' && a.round.seq).toBe(1);
  const cur = await w.round({ op: 'current', gameId: 'hilo' });
  expect(cur.op === 'current' && cur.round?.roundId).toBe(s.round.roundId);
  const stale = w.round({
    op: 'act',
    gameId: 'hilo',
    roundId: s.round.roundId,
    actionId: 'contract-a-0002',
    seq: 0,
    action: { type: 'skip' },
  });
  await expect(stale).rejects.toMatchObject({ code: 'ROUND_CONFLICT' });
});
