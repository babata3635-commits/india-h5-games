import { mergeConfig } from './config';
import { hiloRules } from './hilo';
import { rallyRules } from './rally';
import { minesRules } from './mines';
import { dropRules } from './drop';
import { cryptoRng } from './rng';
import { maxVariant } from './max';
import {
  RoundError,
  type RoundRequest,
  type RoundResponse,
  type RoundView,
  type Rules,
  type WagerConfig,
} from './types';

interface Stored {
  roundId: string;
  gameId: string;
  clientRoundId: string;
  seq: number;
  status: 'open' | 'settled';
  stake: number;
  payout: number;
  state: unknown;
  actions: Record<string, number>;
}

export interface LocalRoundsOptions {
  /** 当前余额 */
  getBalance(): number;
  /** 加/减余额（负数为扣），返回新余额；余额不足时应抛错 */
  addBalance(delta: number, note: string): number;
  storage?: { getItem(k: string): string | null; setItem(k: string, v: string): void };
  storageKey?: string;
  overrides?: Record<string, Partial<WagerConfig>>;
}

const LOCAL_RULES: Record<string, Rules> = Object.fromEntries(
  ([hiloRules, rallyRules, minesRules, dropRules] as Rules[])
    .flatMap((r) => [r, maxVariant(r)])
    .map((r) => [r.gameId, r]),
);

/**
 * 本地对局引擎：没有 sun-api 时（本地开发、mock 钱包）用，规则和服务端是同一份。
 * 只用于开发和演示：本地余额本来就能被改，所以这里不防作弊。
 */
export class LocalRounds {
  private mem = new Map<string, string>();
  constructor(private o: LocalRoundsOptions) {}

  private get store() {
    return (
      this.o.storage ?? {
        getItem: (k: string) => this.mem.get(k) ?? null,
        setItem: (k: string, v: string) => void this.mem.set(k, v),
      }
    );
  }
  private key() {
    return this.o.storageKey ?? 'sun-rounds:local';
  }
  private load(): Record<string, Stored> {
    try {
      return JSON.parse(this.store.getItem(this.key()) ?? '{}') as Record<string, Stored>;
    } catch {
      return {};
    }
  }
  private save(all: Record<string, Stored>) {
    // 只留每个游戏最近的几局
    const kept = Object.values(all)
      .sort((a, b) => (a.roundId < b.roundId ? 1 : -1))
      .slice(0, 20);
    this.store.setItem(
      this.key(),
      JSON.stringify(Object.fromEntries(kept.map((r) => [r.roundId, r]))),
    );
  }

  private rules(gameId: string) {
    const r = LOCAL_RULES[gameId];
    if (!r) throw new RoundError('BAD_REQUEST', 'not a wager game');
    return r;
  }
  private cfg(gameId: string) {
    return mergeConfig(this.rules(gameId).defaults, this.o.overrides?.[gameId]);
  }

  private view(r: Stored): RoundView {
    return {
      roundId: r.roundId,
      gameId: r.gameId,
      seq: r.seq,
      status: r.status,
      stake: r.stake,
      payout: r.payout,
      state: this.rules(r.gameId).view(r.state),
      balance: this.o.getBalance(),
    };
  }

  async handle(req: RoundRequest): Promise<RoundResponse> {
    const all = this.load();
    if (req.op === 'config') {
      const cfg = this.cfg(req.gameId);
      return {
        op: 'config',
        info: {
          ...cfg,
          gameId: req.gameId,
          minAge: 18,
          dailyLossCap: 0,
          dailyStakeCap: 0,
          lossToday: 0,
          stakedToday: 0,
          wagerable: this.o.getBalance(),
          freeSunOnly: false,
          regionBlocked: false,
          cashOut: false,
          transferable: false,
        },
      };
    }
    if (req.op === 'current') {
      const open = Object.values(all).find((r) => r.gameId === req.gameId && r.status === 'open');
      return { op: 'current', round: open ? this.view(open) : null };
    }
    if (req.op === 'start') {
      const dup = Object.values(all).find((r) => r.clientRoundId === req.clientRoundId);
      if (dup) return { op: 'start', round: this.view(dup) };
      const open = Object.values(all).find((r) => r.gameId === req.gameId && r.status === 'open');
      if (open) return { op: 'start', round: { ...this.view(open), resumed: true } };
      const rules = this.rules(req.gameId);
      const cfg = this.cfg(req.gameId);
      if (!cfg.enabled) throw new RoundError('BAD_REQUEST', 'game is disabled');
      const step = rules.create(req.params, cfg, cryptoRng());
      if (step.debit > this.o.getBalance()) throw new RoundError('ROUND_CONFLICT', 'INSUFFICIENT');
      if (step.debit) this.o.addBalance(-step.debit, `${req.gameId}: bet`);
      const r: Stored = {
        roundId: `lr_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
        gameId: req.gameId,
        clientRoundId: req.clientRoundId,
        seq: 0,
        status: step.done ? 'settled' : 'open',
        stake: step.debit,
        payout: step.payout,
        state: step.state,
        actions: {},
      };
      if (step.payout) this.o.addBalance(step.payout, `${req.gameId}: win`);
      all[r.roundId] = r;
      this.save(all);
      return { op: 'start', round: this.view(r) };
    }
    const r = all[req.roundId];
    if (!r || r.gameId !== req.gameId) throw new RoundError('BAD_REQUEST', 'round not found');
    if (r.actions[req.actionId] !== undefined) return { op: 'act', round: this.view(r) };
    if (r.status !== 'open' || r.seq !== req.seq)
      throw new RoundError('ROUND_CONFLICT', 'round state changed');
    const step = this.rules(r.gameId).act(r.state, req.action, this.cfg(r.gameId), cryptoRng());
    if (step.debit > this.o.getBalance()) throw new RoundError('ROUND_CONFLICT', 'INSUFFICIENT');
    if (step.debit) this.o.addBalance(-step.debit, `${r.gameId}: bet`);
    if (step.payout) this.o.addBalance(step.payout, `${r.gameId}: win`);
    r.seq += 1;
    r.actions[req.actionId] = r.seq;
    r.stake += step.debit;
    r.payout += step.payout;
    r.state = step.state;
    if (step.done) r.status = 'settled';
    this.save(all);
    return { op: 'act', round: this.view(r) };
  }
}
