import { parentChannel } from './channels';
import { MOCK_INITIAL_BALANCE } from './default-prices';
import { showMockDialog } from './mock-dialog';
import { MockWallet, type KVStorage } from './mock-wallet';
import {
  PROTOCOL_VERSION,
  SDK_VERSION,
  TIMEOUTS,
  kindOf,
  makeEnvelope,
  roundGameId,
  toRoundRequest,
  randomId,
  type Channel,
  type Envelope,
  type InitResult,
  type PlayStartOk,
  type PlayStep,
  type ResponsePayload,
  type RoundPayload,
  type SpendOkResult,
  type PanelCornerPayload,
} from './protocol';
import {
  SUN_ITEMS,
  WalletError,
  findPrice,
  type ItemAdsInfo,
  type PartyTicket,
  type PlayFeeInfo,
  type PriceItem,
  type RoundResponse,
  type ShareRequest,
  type SpendGives,
  type SunItem,
} from './types';

export interface InitOptions {
  gameId: string;
  /**
   * 是否允许模拟模式（本地假钱包）。默认 false：正式包里没有大厅就直接 init 失败，
   * 不会出现假 Sun。开发时传 true（游戏模板传的是 import.meta.env.DEV）。
   */
  allowMock?: boolean;
}

export interface InitInfo {
  userId: string;
  balance: number;
  prices: PriceItem[];
  /** 当前是否是模拟模式 */
  mock: boolean;
  /** 开局费（大厅开了收费才有）：可以在开始按钮上显示「☀5,000」或「Free」 */
  play?: PlayFeeInfo;
  /** 大厅给这个游戏开了「看广告换道具」时才有 */
  ads?: ItemAdsInfo;
}

export type SpendOutcome =
  /** ad = 这次是看广告拿的（没花 Sun，ticket 为空） */
  | { ok: true; ticket: string; balance: number; ad?: boolean }
  | { ok: false; reason: 'cancelled' | 'insufficient' | 'error' };

export type PlayOutcome =
  /** fee = 本局实际收的（免费局、好友对战、没开收费时为 0） */
  | { ok: true; fee: number; free: boolean }
  /** insufficient = 阳光桶和钱包都不够（大厅已经给玩家看过「阳光不够」面板）；回到菜单即可 */
  | { ok: false; reason: 'insufficient' | 'error' };

export type PartyOutcome =
  | { ok: true; ticket: PartyTicket }
  /** unsupported = 本地钱包 / 模拟模式，没有服务器，不能开房间 */
  | { ok: false; reason: 'unsupported' | 'error'; message?: string };

export type RoundOutcome =
  | { ok: true; result: RoundResponse }
  | {
      ok: false;
      /** insufficient = 余额不足；其余见 message：DAILY_LIMIT / ROUND_CONFLICT / WAGER_DISABLED / timeout … */
      reason: 'insufficient' | 'error';
      message?: string;
    };

export interface ClientEnv {
  /** 强制模式；不传则自动判断 */
  mode?: 'host' | 'mock';
  /** host 模式用的通道；不传则用 window.parent */
  channel?: Channel;
  /** mock 模式用的假钱包 */
  mockWallet?: MockWallet;
  /** mock 模式的确认弹窗；返回 true 表示确认 */
  mockConfirm?: (info: { title: string; message: string }) => Promise<boolean>;
  timeouts?: {
    init?: number;
    spend?: number;
    round?: number;
    party?: number;
    play?: number;
    playEnd?: number;
  };
  /** 模拟模式下的好友房间入场券（本地联调 sun-api 时用） */
  partyTicket?: () => Promise<PartyTicket>;
}

type Unsub = () => void;

function safeLocalStorage(): KVStorage | undefined {
  try {
    const ls = globalThis.localStorage;
    ls.getItem('sun-sdk:probe');
    return ls;
  } catch {
    return undefined;
  }
}

/** 模拟模式：地址带 ?ads=1 时所有道具都能看广告（每局先可花 Sun 买 1 次，跳关只能看）；?ads=extra_moves,revive 只这几个。 */
function mockAdsFromUrl(): ItemAdsInfo | undefined {
  if (typeof window === 'undefined') return undefined;
  const v = new URLSearchParams(window.location.search).get('ads');
  if (!v || v === '0') return undefined;
  const items = v === '1' ? [...SUN_ITEMS] : SUN_ITEMS.filter((i) => v.split(',').includes(i));
  return items.length
    ? { items, perRun: 3, adOnly: ['skip_level', 'unlock'], sunPerRun: 1 }
    : undefined;
}

function fmt(n: number) {
  return n.toLocaleString('en-US');
}

/** 游戏端 SDK。一般直接用导出的单例 `SunSDK`。 */
export class SunSDKClient {
  private env: ClientEnv;
  private mode: 'host' | 'mock' | null = null;
  private channel: Channel | null = null;
  private wallet: MockWallet | null = null;
  private gameId = '';
  private prices: PriceItem[] = [];
  private balance = 0;
  private pending = new Map<string, (r: ResponsePayload) => void>();
  private pauseCbs = new Set<(info: { quiet: boolean }) => void>();
  private resumeCbs = new Set<() => void>();
  private balanceCbs = new Set<(b: number) => void>();
  private langCbs = new Set<(lang: string) => void>();
  private itemAdsCbs = new Set<() => void>();
  private initPromise: Promise<InitInfo> | null = null;
  private spending = false;
  private startingPlay = false;
  private playFee?: PlayFeeInfo;
  private ads?: ItemAdsInfo;

  constructor(env: ClientEnv = {}) {
    this.env = env;
  }

  /** 当前模式；init 之前为 null。 */
  getMode() {
    return this.mode;
  }

  getBalance() {
    return this.balance;
  }

  /** 查某个道具的价格（init 之后可用）。 */
  getPrice(item: SunItem, level?: number) {
    return findPrice(this.prices, item, level);
  }

  /**
   * 看广告换道具（init 之后有；大厅没给这个游戏开时是 undefined）。
   * items 里的道具：Sun 购买次数用完（sunUsed）后，requestSpend() 会让大厅放一条视频，看完才返回 ok。
   */
  getItemAds(): ItemAdsInfo | undefined {
    return this.ads;
  }

  private detectMode(allowMock: boolean): 'host' | 'mock' {
    if (this.env.mode) return this.env.mode;
    if (this.env.channel) return 'host';
    const inFrame = typeof window !== 'undefined' && window.parent !== window;
    const asked =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('sdk') === 'mock';
    if (allowMock && (asked || !inFrame)) return 'mock';
    if (!inFrame) throw new Error('SunSDK init failed: no_host');
    return 'host';
  }

  init(opts: InitOptions): Promise<InitInfo> {
    if (!this.initPromise) {
      this.initPromise = this.doInit(opts).catch((e) => {
        this.initPromise = null;
        throw e;
      });
    }
    return this.initPromise;
  }

  private async doInit(opts: InitOptions): Promise<InitInfo> {
    this.gameId = opts.gameId;
    this.mode = this.detectMode(opts.allowMock === true);

    if (this.mode === 'mock') {
      let initialBalance = MOCK_INITIAL_BALANCE;
      let forced: number | undefined;
      if (typeof window !== 'undefined') {
        const b = new URLSearchParams(window.location.search).get('balance');
        if (b !== null && Number.isFinite(Number(b))) forced = initialBalance = Number(b);
      }
      this.wallet =
        this.env.mockWallet ?? new MockWallet({ storage: safeLocalStorage(), initialBalance });
      if (forced !== undefined) this.wallet.setBalance(forced);
      const [{ userId }, w, prices] = await Promise.all([
        this.wallet.login(),
        this.wallet.getWallet(),
        this.wallet.getPrices(opts.gameId),
      ]);
      this.prices = prices;
      this.balance = w.balance;
      // 本地试「看广告换道具」：地址带 ?ads=1（或 ?ads=extra_moves,revive）
      this.ads = mockAdsFromUrl();
      return {
        userId,
        balance: w.balance,
        prices,
        mock: true,
        ...(this.ads ? { ads: this.ads } : {}),
      };
    }

    this.channel = this.env.channel ?? parentChannel(window, hostOriginFromUrl());
    this.channel.onMessage((m) => this.onHostMessage(m));
    const res = await this.request(
      'init',
      { gameId: opts.gameId, sdkVersion: SDK_VERSION },
      this.env.timeouts?.init ?? TIMEOUTS.init,
    );
    if (!res.ok) throw new Error(`SunSDK init failed: ${res.error.message ?? res.error.code}`);
    const r = res.result as InitResult;
    this.prices = r.prices;
    this.balance = r.balance;
    this.playFee = r.play;
    this.ads = r.ads?.items.length ? r.ads : undefined;
    return {
      userId: r.userId,
      balance: r.balance,
      prices: r.prices,
      mock: false,
      ...(r.play ? { play: r.play } : {}),
      ...(this.ads ? { ads: this.ads } : {}),
    };
  }

  private onHostMessage(msg: Envelope) {
    if (msg.v !== PROTOCOL_VERSION) return;
    switch (kindOf(msg)) {
      case 'response': {
        if (!msg.id) return;
        const cb = this.pending.get(msg.id);
        if (cb) {
          this.pending.delete(msg.id);
          cb(msg.payload as ResponsePayload);
        }
        break;
      }
      case 'pause': {
        const quiet = (msg.payload as { quiet?: unknown } | undefined)?.quiet === true;
        this.pauseCbs.forEach((cb) => cb({ quiet }));
        break;
      }
      case 'resume':
        this.resumeCbs.forEach((cb) => cb());
        break;
      case 'balance': {
        const b = (msg.payload as { balance?: number } | undefined)?.balance;
        if (typeof b === 'number') this.setBalance(b);
        break;
      }
      case 'lang': {
        const l = (msg.payload as { lang?: string } | undefined)?.lang;
        if (typeof l === 'string') this.langCbs.forEach((cb) => cb(l));
        break;
      }
      case 'itemAds': {
        // 进游戏时没查到、大厅后来补查到的「看广告换道具」设置
        const a = msg.payload as ItemAdsInfo | undefined;
        if (!Array.isArray(a?.items) || !a.items.length) break;
        this.ads = a;
        this.itemAdsCbs.forEach((cb) => cb());
        break;
      }
      default:
      // 不认识的消息类型一律忽略（向前兼容）
    }
  }

  private setBalance(b: number) {
    if (b === this.balance) return;
    this.balance = b;
    this.balanceCbs.forEach((cb) => cb(b));
  }

  private request(type: string, payload: unknown, timeoutMs: number): Promise<ResponsePayload> {
    const channel = this.channel;
    if (!channel) {
      return Promise.resolve({ ok: false, error: { code: 'error', message: 'not_initialized' } });
    }
    return new Promise((resolve) => {
      const id = randomId('r');
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ ok: false, error: { code: 'error', message: 'timeout' } });
      }, timeoutMs);
      this.pending.set(id, (r) => {
        clearTimeout(timer);
        resolve(r);
      });
      channel.send(makeEnvelope(type, payload, id));
    });
  }

  /**
   * 开一局：大厅收开局费（先扣阳光桶，不够的扣钱包；前几局免费；好友对战不收）。不会抛异常。
   * **ok 为 true 才能开始这一局**；false 时回到菜单（大厅已经给玩家看过「阳光不够」面板）。
   * 有关卡的游戏每进一关（含失败重开）调一次；无尽类每开一局调一次；好友对战带上 party（房间码）。
   * 模拟模式、没有大厅、大厅没开收费时直接返回 ok。结束时照常调 gameOver()，不用另外处理。
   */
  async startPlay(opts: { level?: number; party?: string } = {}): Promise<PlayOutcome> {
    if (this.mode !== 'host' || !this.playFee) return { ok: true, fee: 0, free: true };
    if (this.startingPlay) return { ok: false, reason: 'error' };
    this.startingPlay = true;
    try {
      const res = await this.request(
        'play',
        {
          op: 'start',
          clientPlayId: `${this.gameId}-play-${randomId()}`,
          ...(opts.level === undefined ? {} : { level: opts.level }),
          ...(opts.party ? { party: opts.party } : {}),
        },
        this.env.timeouts?.play ?? TIMEOUTS.play,
      );
      if (res.ok) {
        const r = res.result as PlayStartOk;
        if (typeof r.balance === 'number') this.setBalance(r.balance);
        if (typeof r.freeLeft === 'number' && this.playFee)
          this.playFee = { ...this.playFee, freeLeft: r.freeLeft };
        return { ok: true, fee: r.fee, free: r.free };
      }
      return { ok: false, reason: res.error.code === 'insufficient' ? 'insufficient' : 'error' };
    } catch {
      return { ok: false, reason: 'error' };
    } finally {
      this.startingPlay = false;
    }
  }

  /** 开局费信息（init 之后有；大厅没开收费时是 undefined）。freeLeft 会随 startPlay 更新。 */
  getPlayFee(): PlayFeeInfo | undefined {
    return this.playFee;
  }

  /**
   * 结束一局但不是 game over（例如过关后回菜单、对战打完）。一般不用调：gameOver() 会自动结束。
   */
  endPlay(p: { level: number; score: number; cleared?: boolean }) {
    if (this.mode !== 'host' || !this.playFee) return;
    void this.request('play', { op: 'end', ...p }, this.env.timeouts?.playEnd ?? TIMEOUTS.playEnd);
  }

  /**
   * 请求花 Sun 买道具。不会抛异常。
   * 确认弹窗由大厅显示（mock 模式下由 SDK 显示）。
   */
  async requestSpend(
    item: SunItem,
    opts: { level?: number; sunUsed?: boolean; adUsed?: boolean; gives?: SpendGives } = {},
  ): Promise<SpendOutcome> {
    if (!this.mode) return { ok: false, reason: 'error' };
    if (this.spending) return { ok: false, reason: 'error' };
    this.spending = true;
    try {
      const clientOrderId = `${this.gameId}-${randomId()}`;
      if (this.mode === 'mock')
        return await this.mockSpend(item, opts.level, clientOrderId, opts.sunUsed === true);

      const res = await this.request(
        'spend',
        {
          item,
          level: opts.level,
          clientOrderId,
          ...(opts.sunUsed ? { sunUsed: true } : {}),
          ...(opts.adUsed ? { adUsed: true } : {}),
          ...(opts.gives ? { gives: opts.gives } : {}),
        },
        this.env.timeouts?.spend ?? TIMEOUTS.spend,
      );
      if (res.ok) {
        const r = res.result as SpendOkResult;
        if (r.ad) return { ok: true, ticket: '', balance: this.balance, ad: true };
        this.setBalance(r.balance);
        return { ok: true, ticket: r.ticket, balance: r.balance };
      }
      return { ok: false, reason: res.error.code };
    } catch {
      return { ok: false, reason: 'error' };
    } finally {
      this.spending = false;
    }
  }

  private async mockSpend(
    item: SunItem,
    level: number | undefined,
    clientOrderId: string,
    sunUsed: boolean,
  ): Promise<SpendOutcome> {
    const wallet = this.wallet!;
    const confirm =
      this.env.mockConfirm ??
      ((info: { title: string; message: string }) =>
        typeof document === 'undefined'
          ? Promise.resolve(true)
          : showMockDialog(document, { ...info, confirmText: 'OK', cancelText: 'Cancel' }));
    const ads = this.ads;
    if (ads?.items.includes(item) && (sunUsed || !ads.sunPerRun || ads.adOnly?.includes(item))) {
      this.pauseCbs.forEach((cb) => cb({ quiet: true }));
      try {
        const yes = await confirm({
          title: 'Watch an ad?',
          message: `${item}\n\nIn the lobby this plays a video.`,
        });
        return yes
          ? { ok: true, ticket: '', balance: this.balance, ad: true }
          : { ok: false, reason: 'cancelled' };
      } finally {
        this.resumeCbs.forEach((cb) => cb());
      }
    }
    const price = findPrice(this.prices, item, level);
    if (price === undefined) return { ok: false, reason: 'error' };

    this.pauseCbs.forEach((cb) => cb({ quiet: false }));
    try {
      const { balance } = await wallet.getWallet();
      if (balance < price) {
        await confirm({
          title: 'Not enough Sun',
          message: `${item} costs ☀${fmt(price)}\nBalance ☀${fmt(balance)}\n\nIn the lobby this opens Key redeem.`,
        });
        return { ok: false, reason: 'insufficient' };
      }
      const yes = await confirm({
        title: `Use ☀${fmt(price)}?`,
        message: `${item}${level !== undefined ? ` · level ${level}` : ''}\nBalance ☀${fmt(balance)}`,
      });
      if (!yes) return { ok: false, reason: 'cancelled' };
      const r = await wallet.spend({ gameId: this.gameId, item, level, clientOrderId });
      this.setBalance(r.balance);
      return { ok: true, ticket: r.ticket, balance: r.balance };
    } catch (e) {
      if (e instanceof WalletError && e.code === 'INSUFFICIENT') {
        return { ok: false, reason: 'insufficient' };
      }
      return { ok: false, reason: 'error' };
    } finally {
      this.resumeCbs.forEach((cb) => cb());
    }
  }

  /**
   * 竞猜对局请求（开局/走一步/查当前局/查配置）。结果由服务端产生，游戏只负责演出来。
   * 不会抛异常。defer: true 时大厅先不更新余额显示，等游戏调 reveal()（防止开奖动画还没播完就剧透）。
   */
  async requestRound(req: RoundPayload): Promise<RoundOutcome> {
    if (!this.mode) return { ok: false, reason: 'error', message: 'not_initialized' };
    const defer = 'defer' in req && req.defer === true;
    try {
      if (this.mode === 'mock') {
        const w = this.wallet!;
        const gid = roundGameId(this.gameId, req.variant);
        if (!gid) return { ok: false, reason: 'error', message: 'bad_request' };
        const res = await w.round(toRoundRequest(req, gid));
        if (res.op === 'start' || res.op === 'act') {
          if (!defer) this.setBalance(res.round.balance);
          else this.deferred = res.round.balance;
        }
        return { ok: true, result: res };
      }
      const res = await this.request('round', req, this.env.timeouts?.round ?? TIMEOUTS.round);
      if (!res.ok)
        return {
          ok: false,
          reason: res.error.code === 'insufficient' ? 'insufficient' : 'error',
          message: res.error.message,
        };
      const r = res.result as RoundResponse;
      if (r.op === 'start' || r.op === 'act') {
        if (!defer) this.setBalance(r.round.balance);
        else this.deferred = r.round.balance;
      }
      return { ok: true, result: r };
    } catch (e) {
      if (e instanceof WalletError)
        return {
          ok: false,
          reason: e.code === 'INSUFFICIENT' ? 'insufficient' : 'error',
          message: e.code,
        };
      return { ok: false, reason: 'error' };
    }
  }

  private deferred: number | null = null;

  /** 开奖动画播完：更新余额显示（游戏内和大厅）。 */
  reveal() {
    if (this.deferred !== null) {
      this.setBalance(this.deferred);
      this.deferred = null;
    }
    this.channel?.send(makeEnvelope('reveal'));
  }

  /**
   * 好友房间入场券。不会抛异常。模拟模式下返回 unsupported，
   * 除非 ClientEnv.partyTicket 提供了（本地联调用）。
   */
  async partyTicket(): Promise<PartyOutcome> {
    if (!this.mode) return { ok: false, reason: 'error', message: 'not_initialized' };
    if (this.mode === 'mock') {
      if (!this.env.partyTicket) return { ok: false, reason: 'unsupported' };
      try {
        return { ok: true, ticket: await this.env.partyTicket() };
      } catch (e) {
        return { ok: false, reason: 'error', message: String(e) };
      }
    }
    const res = await this.request('party', {}, this.env.timeouts?.party ?? TIMEOUTS.party);
    if (res.ok) return { ok: true, ticket: res.result as PartyTicket };
    const m = res.error.message;
    return { ok: false, reason: m === 'unsupported' ? 'unsupported' : 'error', message: m };
  }

  /**
   * 请大厅弹出分享面板（WhatsApp / Telegram / 复制链接 / 分数图卡）。
   * 模拟模式下用浏览器自带的分享或复制链接。
   */
  share(req: ShareRequest) {
    if (this.mode === 'host') {
      this.channel?.send(makeEnvelope('share', req));
      return;
    }
    if (typeof window === 'undefined') return;
    const url = window.location.href;
    const nav = window.navigator as Navigator & { share?: (d: object) => Promise<void> };
    if (nav.share) void nav.share({ url }).catch(() => undefined);
    else void nav.clipboard?.writeText(url).catch(() => undefined);
  }

  /** 请大厅打开 Key 兑换窗口（模拟模式下没有效果）。 */
  openRedeem() {
    this.channel?.send(makeEnvelope('openRedeem'));
  }

  /**
   * 告诉大厅结算面板右上角在哪（大厅把活动金蛋挂在那儿）；面板关掉时传 null。
   * 模拟模式、老大厅都没有效果。
   */
  reportPanelCorner(p: PanelCornerPayload | null) {
    this.channel?.send(makeEnvelope('corner', p ?? undefined));
  }

  /** 请大厅打开「更多游戏」列表（模拟模式下没有效果）。 */
  openGames() {
    this.channel?.send(makeEnvelope('openGames'));
  }

  reportProgress(p: { level: number; score: number; cleared?: number }) {
    this.channel?.send(makeEnvelope('progress', p));
  }

  /** 报告新玩家走到了哪一步（统计流失用）。可以重复报，大厅每台设备只记一次。 */
  reportStep(step: PlayStep) {
    this.channel?.send(makeEnvelope('step', { step }));
  }

  gameOver(p: { level: number; score: number; cleared?: number; timeMs?: number; won?: boolean }) {
    this.channel?.send(makeEnvelope('gameOver', p));
  }

  /** quiet = 大厅要放带声音的视频（看广告换道具）：除了暂停，游戏还要先静音，onResume 时恢复。 */
  onPause(cb: (info: { quiet: boolean }) => void): Unsub {
    this.pauseCbs.add(cb);
    return () => this.pauseCbs.delete(cb);
  }

  onResume(cb: () => void): Unsub {
    this.resumeCbs.add(cb);
    return () => this.resumeCbs.delete(cb);
  }

  /** 余额变化时回调（扣费成功、或玩家在大厅兑换了 Key）。 */
  onBalance(cb: (balance: number) => void): Unsub {
    this.balanceCbs.add(cb);
    return () => this.balanceCbs.delete(cb);
  }

  /** 「看广告换道具」的设置晚到时回调（进游戏那次没查到，大厅后来补上的）；之后 getItemAds() 就有了。 */
  onItemAds(cb: () => void): Unsub {
    this.itemAdsCbs.add(cb);
    return () => this.itemAdsCbs.delete(cb);
  }

  /** 玩家在大厅切换语言时回调。 */
  onLang(cb: (lang: string) => void): Unsub {
    this.langCbs.add(cb);
    return () => this.langCbs.delete(cb);
  }
}

/** 大厅会在游戏 URL 上带 `?host=<大厅 origin>`，用来限定 postMessage 的目标。 */
function hostOriginFromUrl(): string {
  try {
    const h = new URLSearchParams(window.location.search).get('host');
    if (h) return new URL(h).origin;
  } catch {
    /* 忽略非法值 */
  }
  return '*';
}

/** 游戏里直接用的单例。 */
export const SunSDK = new SunSDKClient();
