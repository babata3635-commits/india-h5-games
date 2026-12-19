import { describe, expect, it, vi } from 'vitest';
import {
  MockWallet,
  SunHost,
  SunSDKClient,
  memoryChannelPair,
  type HostUI,
  type PartyTicket,
  type WalletBackend,
} from '../src';

const TICKET: PartyTicket = {
  ticket: 'pt1.x.y',
  expiresAt: 1,
  playerId: '12345678',
  name: 'Asha',
  api: 'https://api.test',
};

function setup(wallet: WalletBackend, share?: HostUI['share']) {
  const [gameCh, hostCh] = memoryChannelPair();
  const ui: HostUI = { confirmSpend: async () => true, promptRedeem: async () => false, share };
  new SunHost({ gameId: 'blocks', channel: hostCh, wallet, ui });
  const sdk = new SunSDKClient({ channel: gameCh, timeouts: { init: 200, party: 300 } });
  return sdk;
}

describe('好友房间：入场券和分享', () => {
  it('大厅的钱包支持时，游戏拿到入场券', async () => {
    const w = new MockWallet({ initialBalance: 0 });
    const sdk = setup(Object.assign(w, { partyTicket: async () => TICKET }));
    await sdk.init({ gameId: 'blocks' });
    expect(await sdk.partyTicket()).toEqual({ ok: true, ticket: TICKET });
  });

  it('本地钱包不支持：unsupported', async () => {
    const sdk = setup(new MockWallet({ initialBalance: 0 }));
    await sdk.init({ gameId: 'blocks' });
    expect(await sdk.partyTicket()).toMatchObject({ ok: false, reason: 'unsupported' });
  });

  it('分享请求带上 gameId；房间码、分数做了清洗', async () => {
    const share = vi.fn();
    const sdk = setup(new MockWallet({ initialBalance: 0 }), share);
    await sdk.init({ gameId: 'blocks' });
    sdk.share({ kind: 'room', room: 'ABC234' });
    sdk.share({ kind: 'score', score: 1234.4, detail: 'x'.repeat(200) });
    sdk.share({ kind: 'room', room: '<script>' });
    await new Promise((r) => setTimeout(r, 0));
    expect(share).toHaveBeenCalledTimes(2);
    expect(share.mock.calls[0]![0]).toEqual({ kind: 'room', room: 'ABC234', gameId: 'blocks' });
    expect(share.mock.calls[1]![0]).toMatchObject({ kind: 'score', score: 1234, gameId: 'blocks' });
    expect(share.mock.calls[1]![0].detail).toHaveLength(80);
  });

  it('模拟模式可以注入入场券（本地联调）', async () => {
    const sdk = new SunSDKClient({ mode: 'mock', partyTicket: async () => TICKET });
    await sdk.init({ gameId: 'blocks', allowMock: true });
    expect(await sdk.partyTicket()).toEqual({ ok: true, ticket: TICKET });
  });
});
