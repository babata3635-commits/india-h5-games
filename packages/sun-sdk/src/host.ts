import {
  PLAY_STEPS,
  PROTOCOL_VERSION,
  kindOf,
  makeEnvelope,
  roundGameId,
  toRoundRequest,
  type Channel,
  type Envelope,
  type ErrorCode,
  type InitPayload,
  type InitResult,
  type PlayPayload,
  type PlayStartOk,
  type PlayStep,
  type ProgressPayload,
  type ResponsePayload,
  type RoundPayload,
  type SpendOkResult,
  type SpendPayload,
  type StepPayload,
  type PanelCornerPayload,
} from './protocol';
import {
  SUN_ITEMS,
  WalletError,
  findPrice,
  type EndPlayResult,
  type ItemAdOutcome,
  type ItemAdRequest,
  type ItemAdsInfo,
  type PlayFeeInfo,
  type PriceItem,
  type ShareRequest,
  type SpendGives,
  type StartPlayResult,
  type SunItem,
  type WalletBackend,
} from './types';

export interface SpendPrompt {
  gameId: string;
  item: SunItem;
  level?: number;
  price: number;
  balance: number;
  /**
   * 这个道具也能看视频拿（看广告换道具）：弹窗左边放「看视频」。没有这一项 = 只能花 Sun。
   * sunUsed：这一局的 Sun 购买次数用完了，只能看视频；adUsed：这一局的视频次数用完了，只能花 Sun。
   */
  ad?: { sunUsed: boolean; adUsed: boolean };
  /** 花 Sun 和看视频各给几个（游戏报了才有）：弹窗里标在两个按钮上 */
  gives?: SpendGives;
}

export interface OutOfSunInfo {
  gameId: string;
  fee: number;
  bucket: number;
  balance: number;
  /** 只靠阳光桶恢复，什么时候够开一局（ms）；null = 等不到 */
  nextPlayAt: number | null;
}

/** 大厅提供的界面：SunHost 需要弹窗时调用。 */
export interface HostUI {
  /** 显示统一扣费确认弹窗。返回 true 表示玩家确认花 Sun；'ad' 表示改看视频（prompt.ad 有值时才会有）。 */
  confirmSpend(prompt: SpendPrompt): Promise<boolean | 'ad'>;
  /** 余额不足：打开 Key 兑换窗口。返回 true 表示玩家兑换成功（余额已增加）。 */
  promptRedeem(prompt: SpendPrompt): Promise<boolean>;
  /** 游戏要求打开兑换窗口（竞猜游戏余额不足时）。可选。 */
  openRedeem?(): void;
  /** 玩家点了游戏主页上的「更多游戏」。可选。 */
  openGames?(): void;
  /** 游戏的结算面板右上角在哪（null = 面板关了），大厅把活动金蛋挂在那儿。可选。 */
  panelCorner?(p: PanelCornerPayload | null): void;
  /**
   * 开局费不够（阳光桶和钱包加起来都不够）：大厅显示「阳光不够」面板（桶多久恢复够、去任务、兑换 Key）。
   * 返回 true 表示玩家补上了（SunHost 会再试一次），false 表示放弃。不实现 = 直接告诉游戏 insufficient。
   */
  outOfSun?(info: OutOfSunInfo): Promise<boolean>;
  /** 游戏要分享（邀请好友进房间 / 晒分数）：弹出分享面板。gameId 由 SunHost 填。可选。 */
  share?(req: ShareRequest & { gameId: string }): void;
  /**
   * 看广告换道具：放一条视频，看完（或按兜底规则白送）返回 'ok'。不实现 = 这个大厅不支持，
   * 所有道具照旧花 Sun。
   */
  watchItemAd?(req: ItemAdRequest): Promise<ItemAdOutcome>;
}

export interface SunHostOptions {
  /** 大厅注册表里的 gameId；游戏 init 时报的 gameId 必须一致 */
  gameId: string;
  channel: Channel;
  wallet: WalletBackend;
  ui: HostUI;
  onBalance?(balance: number): void;
  onProgress?(p: ProgressPayload): void;
  onGameOver?(p: ProgressPayload): void;
  onStep?(step: PlayStep): void;
  /** 开了一局（收了开局费）：大厅更新阳光桶、余额显示 */
  onPlayStart?(r: StartPlayResult): void;
  /** 一局结束：大厅可以提示得了多少经验、有没有升级/破纪录 */
  onPlayEnd?(r: EndPlayResult): void;
  onError?(e: unknown): void;
  /**
   * 建好 SunHost 就马上去拿登录、余额、价格、开局（默认 true），不等游戏发 init。
   * 游戏还在下载时这些请求就在路上了，游戏一 init 立刻有结果。
   */
  prewarm?: boolean;
}

interface InitData {
  userId: string;
  balance: number;
  prices: PriceItem[];
  play?: PlayFeeInfo;
  ads?: ItemAdsInfo;
  /** 「看广告换道具」的设置没查到（断网、服务器出错）：不等于没开，之后要补查 */
  adsMissing: boolean;
}

const MAX_TOPUP_ROUNDS = 3;
/** 进游戏时没查到「看广告换道具」的设置：隔这么久在后台各补查一次（毫秒） */
const ADS_RETRY_MS = [1_000, 4_000, 15_000];
/** 玩家已经点了道具、设置还没查到：最多让他等这么久（毫秒） */
const ADS_TAP_WAIT_MS = 6_000;
/** 与 wallet-api 约定一致 */
const CLIENT_ORDER_ID = /^[A-Za-z0-9_.:-]{8,100}$/;
const GAME_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

const freePlay: PlayStartOk = { fee: 0, free: true };

/** 大厅端：处理 iframe 里游戏发来的 SDK 消息。 */
export class SunHost {
  private off: () => void;
  private prices: PriceItem[] = [];
  /** 这个游戏走广告的道具（没开「看广告换道具」时是 undefined） */
  private ads?: ItemAdsInfo;
  /** 这次进游戏还没查到上面那个设置（查失败了，不是没开） */
  private adsMissing = false;
  private adsLoading?: Promise<void>;
  private adsTimer?: ReturnType<typeof setTimeout>;
  private sessionId = '';
  private tickets: string[] = [];
  private spending = false;
  private destroyed = false;
  /** 提前发出的 init 数据请求；用过一次就清掉，游戏重新 init 时拿新的 */
  private warm?: Promise<InitData>;
  /** 最近一次确知的余额（init、扣费、对局、大厅推送时更新）；不确定时是 undefined */
  private balance?: number;
  /** 正在进行的一局（收过开局费、还没结束） */
  private play?: { id: string; refundUntil: number };
  private lastProgress?: ProgressPayload;
  private startingPlay = false;
  /** 正在开局（收开局费）时是一个没完成的 Promise：看广告换道具等它，才知道这一局的局号 */
  private playSettled: Promise<void> = Promise.resolve();

  /** 正在处理的 init（做完、出错都算结束）；没有就是 undefined */
  private initing?: Promise<void>;

  constructor(private opts: SunHostOptions) {
    this.off = opts.channel.onMessage((m) => void this.handle(m));
    if (opts.prewarm !== false) {
      this.warm = this.loadInitData();
      this.warm.catch(() => undefined); // 失败留给 onInit 重试，这里不报未处理的拒绝
    }
  }

  /** 登录后，余额、价格、开局三个请求同时发（以前是一个接一个）。 */
  private async loadInitData(): Promise<InitData> {
    const { wallet, gameId } = this.opts;
    const { userId } = await wallet.login();
    const [w, prices, ads] = await Promise.all([
      wallet.getWallet(),
      wallet.getPrices(gameId),
      // 查失败（undefined）不挡进游戏，也不当成没开（null）：onInit 之后补查
      this.opts.ui.watchItemAd && wallet.itemAds
        ? wallet.itemAds(gameId).catch(() => undefined)
        : null,
      this.startSession(),
    ]);
    return {
      userId,
      balance: w.balance,
      prices,
      play: wallet.startPlay ? w.play : undefined,
      ...(ads?.items.length ? { ads } : {}),
      adsMissing: ads === undefined,
    };
  }

  /** 补查一次「看广告换道具」的设置；查到了告诉游戏（按钮上的标签跟着换）。同时只发一个请求，失败不抛。 */
  private loadAds(): Promise<void> {
    this.adsLoading ??= (async () => {
      try {
        const ads = await this.opts.wallet.itemAds!(this.opts.gameId);
        if (!this.adsMissing || this.destroyed) return;
        this.adsMissing = false;
        clearTimeout(this.adsTimer);
        if (!ads?.items.length) return;
        this.ads = ads;
        this.opts.channel.send(makeEnvelope('itemAds', ads));
      } catch {
        // 还是没查到：等下一次
      } finally {
        this.adsLoading = undefined;
      }
    })();
    return this.adsLoading;
  }

  private retryAdsLater(n = 0) {
    clearTimeout(this.adsTimer);
    const ms = ADS_RETRY_MS[n];
    if (ms === undefined) return;
    this.adsTimer = setTimeout(() => {
      void this.loadAds().then(() => {
        if (this.adsMissing && !this.destroyed) this.retryAdsLater(n + 1);
      });
    }, ms);
  }

  /** 玩家点了道具而设置还没查到：当场补查，失败再试一次，总共不超过 ADS_TAP_WAIT_MS。 */
  private async loadAdsNow() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<void>((ok) => (timer = setTimeout(ok, ADS_TAP_WAIT_MS)));
    const tries = async () => {
      await this.loadAds();
      if (this.adsMissing) await this.loadAds();
    };
    await Promise.race([tries(), late]);
    clearTimeout(timer);
  }

  destroy() {
    this.destroyed = true;
    this.off();
    clearTimeout(this.adsTimer);
    // 刚开局就离开（加载失败、误点）：在可退还的时间内自动退开局费；否则按最后报的进度结束这一局
    const play = this.play;
    this.play = undefined;
    if (!play) return;
    const { wallet } = this.opts;
    if (Date.now() < play.refundUntil) void wallet.refundPlay?.(play.id).catch(() => undefined);
    else void this.endPlay(play.id, this.lastProgress).catch(() => undefined);
  }

  /** quiet：大厅要放带声音的东西（看广告换道具的视频），让游戏顺便静音，resume 时恢复。 */
  pause(opts?: { quiet?: boolean }) {
    this.opts.channel.send(
      opts?.quiet ? makeEnvelope('pause', { quiet: true }) : makeEnvelope('pause'),
    );
  }

  resume() {
    this.opts.channel.send(makeEnvelope('resume'));
  }

  /** 余额在大厅侧变化（例如兑换 Key）后调用，通知游戏更新显示。 */
  pushBalance(balance: number) {
    this.balance = balance;
    this.opts.channel.send(makeEnvelope('balance', { balance }));
  }

  /** 玩家在大厅切换语言后调用。 */
  pushLang(lang: string) {
    this.opts.channel.send(makeEnvelope('lang', { lang }));
  }

  private respond(id: string, payload: ResponsePayload) {
    if (this.destroyed) return;
    this.opts.channel.send(makeEnvelope('response', payload, id));
  }

  private fail(id: string, code: ErrorCode, message?: string) {
    this.respond(id, { ok: false, error: message ? { code, message } : { code } });
  }

  private async handle(msg: Envelope) {
    try {
      if (msg.v !== PROTOCOL_VERSION) {
        if (msg.id) this.fail(msg.id, 'error', 'unsupported_version');
        return;
      }
      switch (kindOf(msg)) {
        case 'init':
          if (msg.id) {
            const p = this.onInit(msg.id, msg.payload as InitPayload);
            this.initing = p.then(
              () => undefined,
              () => undefined,
            );
            await p;
          }
          break;
        case 'spend':
          if (msg.id) {
            // 大厅晚到时（游戏的 init 已经由页面里的小脚本先回答了），补收到的 init 和后面的消息是一口气交过来的：
            // 等自己这边的 init 做完（价格到手）再处理扣费
            await this.initing;
            await this.onSpend(msg.id, msg.payload as SpendPayload);
          }
          break;
        case 'progress':
          this.lastProgress = msg.payload as ProgressPayload;
          this.opts.onProgress?.(msg.payload as ProgressPayload);
          break;
        case 'play':
          if (msg.id) await this.onPlay(msg.id, msg.payload as PlayPayload);
          break;
        case 'step': {
          const step = (msg.payload as StepPayload | undefined)?.step;
          if (step && PLAY_STEPS.includes(step)) this.opts.onStep?.(step);
          break;
        }
        case 'gameOver':
          await this.onGameOver(msg.payload as ProgressPayload);
          break;
        case 'round':
          if (msg.id) await this.onRound(msg.id, msg.payload as RoundPayload);
          break;
        case 'reveal': {
          // 游戏播完开奖动画，现在可以在大厅显示新余额了
          const w = await this.opts.wallet.getWallet();
          this.balance = w.balance;
          this.opts.onBalance?.(w.balance);
          break;
        }
        case 'openRedeem':
          this.opts.ui.openRedeem?.();
          break;
        case 'openGames':
          this.opts.ui.openGames?.();
          break;
        case 'corner':
          this.opts.ui.panelCorner?.(validCorner(msg.payload));
          break;
        case 'party':
          if (msg.id) await this.onParty(msg.id);
          break;
        case 'share':
          this.onShare(msg.payload);
          break;
        default:
        // 忽略不认识的消息
      }
    } catch (e) {
      this.opts.onError?.(e);
      if (msg.id) this.fail(msg.id, 'error');
    }
  }

  private async onInit(id: string, p: InitPayload) {
    if (!p || p.gameId !== this.opts.gameId || !GAME_ID.test(p.gameId)) {
      this.fail(id, 'error', 'game_id_mismatch');
      return;
    }
    const warm = this.warm;
    this.warm = undefined;
    const data = await (warm ?? this.loadInitData()).catch(() => this.loadInitData());
    const { userId, prices } = data;
    this.prices = prices;
    this.balance = data.balance;
    this.ads = data.ads;
    this.adsMissing = data.adsMissing;
    const result: InitResult = {
      userId,
      balance: data.balance,
      prices,
      sessionId: this.sessionId,
      ...(data.play ? { play: data.play } : {}),
      ...(data.ads ? { ads: data.ads } : {}),
    };
    this.opts.onBalance?.(data.balance);
    this.respond(id, { ok: true, result });
    if (this.adsMissing) this.retryAdsLater();
  }

  private async startSession() {
    this.tickets = [];
    try {
      this.sessionId = (await this.opts.wallet.startSession(this.opts.gameId)).sessionId;
    } catch (e) {
      // 开局统计失败不应该挡住玩家玩游戏
      this.sessionId = '';
      this.opts.onError?.(e);
    }
  }

  private async onSpend(id: string, p: SpendPayload) {
    const levelOk = p?.level === undefined || (Number.isInteger(p.level) && p.level > 0);
    if (
      !p ||
      !SUN_ITEMS.includes(p.item) ||
      typeof p.clientOrderId !== 'string' ||
      !CLIENT_ORDER_ID.test(p.clientOrderId) ||
      !levelOk
    ) {
      this.fail(id, 'error', 'bad_request');
      return;
    }
    if (this.spending) {
      this.fail(id, 'error', 'busy');
      return;
    }
    const waited = this.adsMissing;
    if (waited) {
      // 不知道这个道具能不能看视频拿：先补查。不能当成没开直接走花 Sun，那样没注册的玩家只会看到注册提示
      this.spending = true;
      this.pause();
      try {
        await this.loadAdsNow();
      } finally {
        this.spending = false;
      }
      if (this.adsMissing) {
        this.fail(id, 'error', 'ads_unknown');
        this.resume();
        return;
      }
    }
    const ads = this.ads?.items.includes(p.item) ? this.ads : undefined;
    const price = findPrice(this.prices, p.item, p.level);
    // 跳关这类只能看视频的、或后台没给 Sun 购买次数的：直接放视频
    if (ads && (ads.adOnly?.includes(p.item) || !ads.sunPerRun || price === undefined))
      return this.onAdSpend(id, p);
    if (price === undefined) {
      if (waited) this.resume();
      this.fail(id, 'error', 'no_price');
      return;
    }

    this.spending = true;
    this.pause();
    try {
      const { wallet, ui, gameId } = this.opts;
      let sunUsed = p.sunUsed === true;
      const adUsed = p.adUsed === true;
      const gives = validGives(p.gives);
      for (let round = 0; round <= MAX_TOPUP_ROUNDS; round++) {
        // 已知余额够付时直接弹确认，不再先问一次服务器（少一次往返，点了道具马上有反应）。
        // 余额以服务器扣费结果为准：万一其实不够，spend 会返回 INSUFFICIENT，下一轮重新查。
        let balance = this.balance;
        if (balance === undefined || balance < price) {
          balance = (await wallet.getWallet()).balance;
          this.balance = balance;
          this.opts.onBalance?.(balance);
        }
        const prompt: SpendPrompt = {
          gameId,
          item: p.item,
          level: p.level,
          price,
          balance,
          ...(ads ? { ad: { sunUsed, adUsed } } : {}),
          ...(gives ? { gives } : {}),
        };

        // 能看视频的道具：Sun 不够也先弹出来，让玩家选看视频；选了花 Sun 再去兑换
        if (ads) {
          const choice = await ui.confirmSpend(prompt);
          if (!choice) return this.fail(id, 'cancelled');
          if (choice === 'ad') return await this.playItemAd(id, p);
          if (sunUsed) return this.fail(id, 'error', 'sun_limit');
        }
        if (balance < price) {
          const redeemed = await ui.promptRedeem(prompt);
          if (!redeemed) return this.fail(id, 'insufficient');
          continue;
        }

        if (!ads && !(await ui.confirmSpend(prompt))) return this.fail(id, 'cancelled');

        try {
          const r = await wallet.spend({
            gameId,
            item: p.item,
            level: p.level,
            clientOrderId: p.clientOrderId,
          });
          this.tickets.push(r.ticket);
          this.balance = r.balance;
          this.opts.onBalance?.(r.balance);
          const result: SpendOkResult = {
            ticket: r.ticket,
            orderId: r.orderId,
            balance: r.balance,
          };
          return this.respond(id, { ok: true, result });
        } catch (e) {
          this.balance = undefined;
          if (e instanceof WalletError && e.code === 'INSUFFICIENT') continue;
          // 服务端说这一局已经花 Sun 买过了：重新弹出来，只留看视频
          if (ads && e instanceof WalletError && e.details?.scope === 'sun') {
            sunUsed = true;
            continue;
          }
          throw e;
        }
      }
      this.fail(id, 'insufficient');
    } finally {
      this.spending = false;
      this.resume();
    }
  }

  private async onRound(id: string, p: RoundPayload) {
    const wallet = this.opts.wallet;
    const op = (p as { op?: unknown } | null)?.op;
    if (!wallet.round) return this.fail(id, 'error', 'unsupported');
    if (op !== 'config' && op !== 'current' && op !== 'start' && op !== 'act')
      return this.fail(id, 'error', 'bad_request');
    const gid = roundGameId(this.opts.gameId, (p as { variant?: unknown }).variant);
    if (!gid || !GAME_ID.test(gid)) return this.fail(id, 'error', 'bad_request');
    const req = toRoundRequest(p, gid);
    try {
      const res = await wallet.round(req);
      const defer = (p as { defer?: boolean }).defer === true;
      if (res.op === 'start' || res.op === 'act') this.balance = res.round.balance;
      if ((res.op === 'start' || res.op === 'act') && !defer)
        this.opts.onBalance?.(res.round.balance);
      this.respond(id, { ok: true, result: res });
    } catch (e) {
      if (e instanceof WalletError)
        return this.fail(id, e.code === 'INSUFFICIENT' ? 'insufficient' : 'error', e.code);
      throw e;
    }
  }

  private async onParty(id: string) {
    const wallet = this.opts.wallet;
    if (!wallet.partyTicket) return this.fail(id, 'error', 'unsupported');
    try {
      await wallet.login();
      this.respond(id, { ok: true, result: await wallet.partyTicket() });
    } catch (e) {
      if (e instanceof WalletError) return this.fail(id, 'error', e.code);
      throw e;
    }
  }

  private onShare(p: unknown) {
    const share = this.opts.ui.share;
    if (!share || !p || typeof p !== 'object') return;
    const r = p as Record<string, unknown>;
    if (r.kind !== 'room' && r.kind !== 'score') return;
    const req: ShareRequest & { gameId: string } = { kind: r.kind, gameId: this.opts.gameId };
    if (typeof r.room === 'string' && /^[A-Z0-9]{4,8}$/.test(r.room)) req.room = r.room;
    if (typeof r.score === 'number' && Number.isFinite(r.score)) req.score = Math.round(r.score);
    if (typeof r.detail === 'string') req.detail = r.detail.slice(0, 80);
    if (req.kind === 'room' && !req.room) return;
    share(req);
  }

  /** 看广告换道具：大厅放一条视频，看完才告诉游戏成功。不动余额。 */
  private async onAdSpend(id: string, p: SpendPayload) {
    this.spending = true;
    try {
      await this.playItemAd(id, p);
    } finally {
      this.spending = false;
      this.resume();
    }
  }

  /** 放视频并回复游戏。spending 标记和恢复游戏由调用的一方收尾。 */
  private async playItemAd(id: string, p: SpendPayload) {
    const { ui, gameId } = this.opts;
    this.pause({ quiet: true });
    try {
      // 刚开局就点了道具：等开局费收完，服务端才能把这次广告算进这一局的次数
      await this.playSettled;
      const r = await ui.watchItemAd!({
        gameId,
        item: p.item,
        ...(p.level === undefined ? {} : { level: p.level }),
        ...(this.play ? { playId: this.play.id } : {}),
      });
      if (r === 'ok') {
        const result: SpendOkResult = {
          ticket: '',
          orderId: '',
          balance: this.balance ?? 0,
          ad: true,
        };
        return this.respond(id, { ok: true, result });
      }
      if (r === 'cancelled') return this.fail(id, 'cancelled');
      this.fail(id, 'error', r === 'limit' ? 'ad_limit' : 'ad_error');
    } catch (e) {
      this.opts.onError?.(e);
      this.fail(id, 'error', 'ad_error');
    }
  }

  /** 结束一局（记成绩、给经验）。失败不影响游戏。 */
  private async endPlay(
    playId: string,
    p?: { score?: number; level?: number; timeMs?: number },
    cleared?: boolean,
  ) {
    const timeMs = Math.round(Number(p?.timeMs) || 0);
    const wallet = this.opts.wallet;
    if (!wallet.endPlay) return;
    try {
      const r = await wallet.endPlay({
        playId,
        score: Math.max(0, Math.floor(Number(p?.score) || 0)),
        level: Math.max(0, Math.floor(Number(p?.level) || 0)),
        ...(cleared === undefined ? {} : { cleared }),
        ...(timeMs > 0 ? { timeMs } : {}),
      });
      if (!this.destroyed) this.opts.onPlayEnd?.(r);
    } catch (e) {
      this.opts.onError?.(e);
    }
  }

  private async onPlay(id: string, p: PlayPayload) {
    const { wallet, ui, gameId } = this.opts;
    if (p?.op === 'end') {
      const play = this.play;
      this.play = undefined;
      if (play)
        await this.endPlay(play.id, p, typeof p.cleared === 'boolean' ? p.cleared : undefined);
      return this.respond(id, { ok: true, result: {} });
    }
    const levelOk = p?.level === undefined || (Number.isInteger(p.level) && p.level >= 0);
    if (
      p?.op !== 'start' ||
      typeof p.clientPlayId !== 'string' ||
      !CLIENT_ORDER_ID.test(p.clientPlayId) ||
      !levelOk ||
      (p.party !== undefined && typeof p.party !== 'string')
    )
      return this.fail(id, 'error', 'bad_request');
    // 后端不收开局费（本地钱包、旧服务端）：直接放行
    if (!wallet.startPlay) return this.respond(id, { ok: true, result: freePlay });
    if (this.startingPlay) return this.fail(id, 'error', 'busy');
    this.startingPlay = true;
    let settled = () => {};
    this.playSettled = new Promise<void>((ok) => (settled = ok));
    try {
      // 上一局没报结束就开了新的（重开本关）：按最后报的进度结束上一局
      const prev = this.play;
      this.play = undefined;
      if (prev) await this.endPlay(prev.id, this.lastProgress);
      this.lastProgress = undefined;

      for (let round = 0; round <= MAX_TOPUP_ROUNDS; round++) {
        try {
          const r = await wallet.startPlay({
            gameId,
            clientPlayId: p.clientPlayId,
            ...(p.level === undefined ? {} : { level: p.level }),
            ...(p.party ? { party: p.party } : {}),
          });
          this.play = { id: r.playId, refundUntil: r.refundUntil };
          this.balance = r.balance;
          this.opts.onBalance?.(r.balance);
          this.opts.onPlayStart?.(r);
          const result: PlayStartOk = {
            fee: r.fee,
            free: r.free,
            balance: r.balance,
            freeLeft: r.freeLeft,
          };
          return this.respond(id, { ok: true, result });
        } catch (e) {
          if (!(e instanceof WalletError) || e.code !== 'INSUFFICIENT') throw e;
          if (!ui.outOfSun) return this.fail(id, 'insufficient');
          const d = e.details ?? {};
          const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
          this.pause();
          let topped = false;
          try {
            topped = await ui.outOfSun({
              gameId,
              fee: num(d.fee),
              bucket: num(d.bucket),
              balance: num(d.balance),
              nextPlayAt: typeof d.nextPlayAt === 'number' ? d.nextPlayAt : null,
            });
          } finally {
            this.resume();
          }
          if (!topped) return this.fail(id, 'insufficient');
        }
      }
      this.fail(id, 'insufficient');
    } catch (e) {
      if (e instanceof WalletError) return this.fail(id, 'error', e.code);
      throw e;
    } finally {
      this.startingPlay = false;
      settled();
    }
  }

  private async onGameOver(p: ProgressPayload) {
    this.opts.onGameOver?.(p);
    // 这一局收过开局费：结束它（记成绩、给经验）
    const play = this.play;
    this.play = undefined;
    this.lastProgress = undefined;
    if (play) await this.endPlay(play.id, p, typeof p?.won === 'boolean' ? p.won : undefined);
    const sessionId = this.sessionId;
    const tickets = this.tickets;
    if (sessionId) {
      try {
        await this.opts.wallet.endSession({
          sessionId,
          score: Number(p?.score) || 0,
          level: Number(p?.level) || 0,
          tickets,
        });
      } catch (e) {
        this.opts.onError?.(e);
      }
    }
    // 下一局开新的 session
    await this.startSession();
  }
}

/** 游戏报来的「花 Sun 给几个、看视频给几个」：两个都要是 1–99 的整数，不对就不标。 */
function validGives(g: unknown): SpendGives | undefined {
  if (!g || typeof g !== 'object') return undefined;
  const { sun, ad } = g as Record<string, unknown>;
  const ok = (v: unknown): v is number => Number.isInteger(v) && Number(v) >= 1 && Number(v) <= 99;
  return ok(sun) && ok(ad) ? { sun, ad } : undefined;
}

/** 游戏报来的面板角位置：数字都要在合理范围里，不对就当没有（null）。 */
function validCorner(p: unknown): PanelCornerPayload | null {
  if (!p || typeof p !== 'object') return null;
  const { x, y, size, under } = p as Record<string, unknown>;
  const ok = (v: unknown, lo: number, hi: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
  if (!ok(x, 0, 1) || !ok(y, 0, 1) || !ok(size, 0.01, 0.5)) return null;
  const u = (under ?? {}) as Record<string, unknown>;
  return {
    x: x as number,
    y: y as number,
    size: size as number,
    ...(ok(u.x, 0, 1) && ok(u.y, 0, 1) ? { under: { x: u.x as number, y: u.y as number } } : {}),
  };
}
