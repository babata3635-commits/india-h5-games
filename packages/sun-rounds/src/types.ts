/** 随机源。服务端用 crypto，本地假钱包和测试可以换成别的。 */
export interface Rng {
  /** [0, n) 的均匀整数 */
  int(n: number): number;
  /** [0, 1) 的均匀小数 */
  float(): number;
}

export type RoundErrorCode = 'BAD_REQUEST' | 'ROUND_CONFLICT';

export class RoundError extends Error {
  constructor(
    readonly code: RoundErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'RoundError';
  }
}

export const badRound = (message: string) => new RoundError('BAD_REQUEST', message);

/** 每个竞猜游戏的可调参数。服务端可以用 PUT /v1/admin/wager-games 覆盖默认值。 */
export interface WagerConfig {
  enabled: boolean;
  /** 单注下限/上限（Sun） */
  minStake: number;
  maxStake: number;
  /** 界面上的快捷押注额 */
  stakes: number[];
  /** 返奖率，万分比（9600 = 96%） */
  rtpBps: number;
  /** 单局最高派奖（Sun）；到顶自动结算 */
  maxPayout: number;
  /**
   * 幸运加倍表：[倍数, 万分比概率]。每次开奖另外独立抽一次，抽中时这次赢的钱再乘倍数。
   * 基础赔率会按加倍的期望相应调低，所以总返奖率仍是 rtpBps；只是输赢的波动更大、有惊喜。
   * 空数组 = 不加倍。
   */
  lucky: Array<[number, number]>;
}

/** 规则走一步的结果：新状态、这一步要扣多少、要派多少、对局是否结束。 */
export interface Step<S> {
  state: S;
  debit: number;
  payout: number;
  done: boolean;
}

export interface Rules<S = unknown, V = unknown> {
  gameId: string;
  defaults: WagerConfig;
  /** 开局。params 来自客户端，必须完整校验。 */
  create(params: unknown, cfg: WagerConfig, rng: Rng): Step<S>;
  /** 走一步。action 来自客户端，必须完整校验。 */
  act(state: S, action: unknown, cfg: WagerConfig, rng: Rng): Step<S>;
  /** 给客户端看的状态（不能包含还没公开的信息）。 */
  view(state: S): V;
}

// ---------- 钱包接口里的对局请求/响应（SDK、大厅、sun-api 共用） ----------

export type RoundRequest =
  | { op: 'config'; gameId: string }
  | { op: 'current'; gameId: string }
  | {
      op: 'start';
      gameId: string;
      /** 幂等键：同一个 clientRoundId 重复请求返回同一局 */
      clientRoundId: string;
      params: unknown;
      /** 结算时先不更新大厅显示的余额，等游戏播完动画调 reveal（防剧透） */
      defer?: boolean;
    }
  | {
      op: 'act';
      gameId: string;
      roundId: string;
      /** 幂等键：同一个 actionId 重复请求不会走第二步 */
      actionId: string;
      /** 客户端看到的对局步数；和服务端不一致说明状态过期 */
      seq: number;
      action: unknown;
      defer?: boolean;
    };

export interface RoundView<V = unknown> {
  roundId: string;
  gameId: string;
  seq: number;
  status: 'open' | 'settled';
  /** 本局累计押注 */
  stake: number;
  /** 本局派奖（未结算时为 0） */
  payout: number;
  state: V;
  /** 这次请求之后的余额 */
  balance: number;
  /** start 时发现已有未结束的对局，返回的是那一局（没有新扣费） */
  resumed?: boolean;
}

/** 给游戏显示用的配置和今日用量。 */
export interface WagerInfo extends WagerConfig {
  gameId: string;
  /** 进入前需要确认的最低年龄；0 = 不显示年龄确认 */
  minAge: number;
  /** 每日净亏损上限 / 每日押注总额上限（Sun）；0 = 不限 */
  dailyLossCap: number;
  dailyStakeCap: number;
  lossToday: number;
  stakedToday: number;
  /**
   * 能用来押注的余额。freeSunOnly 时 = 余额 − 还没花掉的充值 Sun（充值的 Sun 只能买道具，不能押注）。
   */
  wagerable: number;
  freeSunOnly: boolean;
  /** 当前地区不能玩竞猜（按 IP 国家屏蔽） */
  regionBlocked: boolean;
  /** 恒为 false：Sun 不能提现，也不能转给别人 */
  cashOut: false;
  transferable: false;
}

export type RoundResponse =
  | { op: 'config'; info: WagerInfo }
  | { op: 'current'; round: RoundView | null }
  | { op: 'start' | 'act'; round: RoundView };

export const ROUND_ID = /^[A-Za-z0-9_.:-]{8,100}$/;
