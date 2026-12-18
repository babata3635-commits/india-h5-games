import { describe, expect, it } from 'vitest';
import { MockWallet, WalletError, memoryStorage } from '../src';

const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return (e as WalletError).code;
  }
  return 'NO_ERROR';
};

describe('MockWallet', () => {
  it('starts with 100,000 Sun and persists state', async () => {
    const storage = memoryStorage();
    const a = new MockWallet({ storage });
    expect((await a.getWallet()).balance).toBe(100_000);
    await a.spend({ gameId: 'g', item: 'revive', clientOrderId: 'o1' });
    const b = new MockWallet({ storage });
    expect((await b.getWallet()).balance).toBe(95_000);
    expect((await b.login()).userId).toBe((await a.login()).userId);
  });

  it('spend is idempotent by clientOrderId', async () => {
    const w = new MockWallet();
    const r1 = await w.spend({ gameId: 'g', item: 'revive', clientOrderId: 'same' });
    const r2 = await w.spend({ gameId: 'g', item: 'revive', clientOrderId: 'same' });
    expect(r2.ticket).toBe(r1.ticket);
    expect((await w.getWallet()).balance).toBe(95_000);
  });

  it('rejects spend when balance is too low', async () => {
    const w = new MockWallet({ initialBalance: 100 });
    expect(await code(w.spend({ gameId: 'g', item: 'revive', clientOrderId: 'o' }))).toBe(
      'INSUFFICIENT',
    );
    expect((await w.getWallet()).balance).toBe(100);
  });

  it('uses level price when present', async () => {
    const w = new MockWallet({
      prices: [
        { item: 'skip_level', price: 10_000 },
        { item: 'skip_level', level: 5, price: 20_000 },
      ],
    });
    await w.spend({ gameId: 'g', item: 'skip_level', level: 5, clientOrderId: 'a' });
    expect((await w.getWallet()).balance).toBe(80_000);
    await w.spend({ gameId: 'g', item: 'skip_level', level: 2, clientOrderId: 'b' });
    expect((await w.getWallet()).balance).toBe(70_000);
  });

  it('redeems a key once', async () => {
    const w = new MockWallet({ initialBalance: 0 });
    expect(await w.redeem(' demo-100k ')).toEqual({ credited: 100_000, balance: 100_000 });
    expect(await code(w.redeem('DEMO-100K'))).toBe('KEY_USED');
    expect(await code(w.redeem('nope'))).toBe('KEY_INVALID');
    expect((await w.redeem('SUN-AB12-CD34-EF56')).balance).toBe(200_000);
  });

  it('rate limits after repeated failures', async () => {
    let t = 0;
    const w = new MockWallet({ now: () => t });
    for (let i = 0; i < 5; i++) expect(await code(w.redeem('bad'))).toBe('KEY_INVALID');
    expect(await code(w.redeem('DEMO-100K'))).toBe('RATE_LIMITED');
    t = 61_000;
    expect((await w.redeem('DEMO-100K')).credited).toBe(100_000);
  });
});
