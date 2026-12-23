import {
  RoundError,
  cryptoRng,
  mergeConfig,
  rulesFor,
  type RoundView,
  type Rules,
  type Step,
  type WagerConfig,
  type WagerInfo,
} from '@khelo/sun-rounds';
import { uuid } from './crypto';
import { blockedCountries, getLimits, type Env, type Limits } from './env';
import { ApiError } from './errors';
import { DEFAULTS } from './settings';
import { getUser } from './wallet';

/**
 * 竞猜类游戏的对局：开局、走一步、查当前局。
 *
 * - 结果只在服务端产生（crypto 随机数），规则是 @khelo/sun-rounds 里的纯函数，客户端只能报「押多少、猜什么」。
 * - 扣押注、派奖、写账本、推进对局在同一个 D1 事务（batch）里完成，条件不满足时整批都不生效。
 * - start 按 (user, clientRoundId) 幂等；act 按 (round, actionId) 幂等，并且用 seq 做乐观锁，
 *   同一步不可能走两次，重试也不会重新抽结果。
 * - 每日上限：净亏损上限（把这次押注当作可能全输来算）和押注总额上限，按统计时区分天。
 * - Sun 不能提现、不能转给别人：这里只有扣和派，没有任何出金接口。
 */

interface RoundRow {
  id: string;
  user_id: string;
  game_id: string;
  client_round_id: string;
  seq: number;
  status: 'open' | 'settled';
  stake: number;
  payout: number;
  state: string;
}

function rulesOr404(gameId: string): Rules {
  const r = rulesFor(gameId);
  if (!r) throw new ApiError('NOT_FOUND', 'not a wager game');
  return r;
}

export async function wagerConfig(db: D1Database, gameId: string): Promise<WagerConfig> {
  const rules = rulesOr404(gameId);
  const row = await db
    .prepare('SELECT config FROM wager_games WHERE game_id = ?')
    .bind(gameId)
    .first<{ config: string }>();
  // 存进去时已经校验过；这里再合并一次，代码里的默认值变了也能带上新字段
  return row ? mergeConfig(rules.defaults, JSON.parse(row.config)) : rules.defaults;
}

/** 运营后台改配置。传入的是覆盖项（部分字段）。 */
export async function putWagerConfig(db: D1Database, gameId: string, input: unknown, now: number) {
  const rules = rulesOr404(gameId);
  let cfg: WagerConfig;
  try {
    cfg = mergeConfig(rules.defaults, input);
  } catch (e) {
    throw toApi(e);
  }
  await db
    .prepare(
      `INSERT INTO wager_games (game_id, config, updated_at) VALUES (?1, ?2, ?3)
       ON CONFLICT (game_id) DO UPDATE SET config = excluded.config, updated_at = excluded.updated_at`,
    )
    .bind(gameId, JSON.stringify(input ?? {}), now)
    .run();
  return cfg;
}

function dayStartOf(limits: Limits, now: number) {
  const tz = limits.statsTzOffsetMin * 60_000;
  return Math.floor((now + tz) / 86_400_000) * 86_400_000 - tz;
}

async function usageToday(db: D1Database, userId: string, dayStart: number) {
  const r = await db
    .prepare(
      `SELECT COALESCE(-SUM(CASE WHEN type = 'bet' THEN amount END), 0) AS staked,
              COALESCE(-SUM(amount), 0) AS net
       FROM ledger WHERE user_id = ?1 AND type IN ('bet', 'win') AND created_at >= ?2`,
    )
    .bind(userId, dayStart)
    .first<{ staked: number; net: number }>();
  return { stakedToday: r?.staked ?? 0, lossToday: Math.max(0, r?.net ?? 0) };
}

export const regionBlocked = (env: Env, country: string | undefined) =>
  !!country && blockedCountries(env).includes(country.toUpperCase());

function guardRegion(env: Env, country: string | undefined) {
  if (regionBlocked(env, country))
    throw new ApiError('WAGER_REGION', 'prediction games are not available in your region');
}

export async function wagerInfo(
  env: Env,
  userId: string,
  gameId: string,
  now: number,
  country?: string,
) {
  const limits = getLimits(env);
  const cfg = await wagerConfig(env.DB, gameId);
  const usage = await usageToday(env.DB, userId, dayStartOf(limits, now));
  const u = await getUser(env.DB, userId);
  const info: WagerInfo = {
    ...cfg,
    enabled: cfg.enabled && limits.wagerEnabled === 1,
    gameId,
    minAge: limits.wagerMinAge,
    dailyLossCap: limits.wagerDailyLossCap,
    dailyStakeCap: limits.wagerDailyStakeCap,
    ...usage,
    wagerable: await wagerable(env, userId, u.balance),
    freeSunOnly: limits.wagerFreeSunOnly === 1,
    regionBlocked: regionBlocked(env, country),
    cashOut: false,
    transferable: false,
  };
  return info;
}

function toApi(e: unknown): unknown {
  if (e instanceof RoundError)
    return new ApiError(e.code === 'ROUND_CONFLICT' ? 'ROUND_CONFLICT' : 'BAD_REQUEST', e.message);
  return e;
}

function run<S>(fn: () => Step<S>): Step<S> {
  try {
    return fn();
  } catch (e) {
    throw toApi(e);
  }
}

async function viewOf(
  db: D1Database,
  r: RoundRow,
  extra: Partial<RoundView> = {},
  /** 调用方已经在同一趟查询里拿到余额时传进来，省一次查询 */
  knownBalance?: number,
): Promise<RoundView> {
  const u = knownBalance === undefined ? await getUser(db, r.user_id) : { balance: knownBalance };
  return {
    roundId: r.id,
    gameId: r.game_id,
    seq: r.seq,
    status: r.status,
    stake: r.stake,
    payout: r.payout,
    state: rulesOr404(r.game_id).view(JSON.parse(r.state)),
    balance: u.balance,
    ...extra,
  };
}

const findBy = (db: D1Database, sql: string, ...args: unknown[]) =>
  db
    .prepare(`SELECT * FROM rounds WHERE ${sql}`)
    .bind(...args)
    .first<RoundRow>();

export async function currentRound(db: D1Database, userId: string, gameId: string) {
  rulesOr404(gameId);
  const r = await findBy(db, `user_id = ? AND game_id = ? AND status = 'open'`, userId, gameId);
  return r ? viewOf(db, r) : null;
}

/**
 * 还没花掉的充值 Sun（充值的先花在道具上）。只看账本，不依赖支付模块的表结构。
 * u 是 SQL 参数占位符。
 */
export const paidLeftSql = (u: string) => `MAX(0,
  (SELECT COALESCE(SUM(amount), 0) FROM ledger WHERE user_id = ${u} AND type = 'purchase')
  + (SELECT COALESCE(SUM(amount), 0) FROM ledger WHERE user_id = ${u} AND type = 'spend'))`;

/** 条件：可押注余额够、没超每日上限。u = userId，d = debit，s = 今日起点，loss/stake = 两个上限，free = 只用非充值 Sun */
function capsSql(u: string, d: string, s: string, loss: string, stake: string, free: string) {
  return `(SELECT balance FROM users WHERE id = ${u} AND status = 'active')
      - (CASE WHEN ${free} = 1 THEN ${paidLeftSql(u)} ELSE 0 END) >= ${d}
    AND (${d} = 0 OR ${loss} = 0 OR (SELECT COALESCE(-SUM(amount), 0) FROM ledger
          WHERE user_id = ${u} AND type IN ('bet', 'win') AND created_at >= ${s}) + ${d} <= ${loss})
    AND (${d} = 0 OR ${stake} = 0 OR (SELECT COALESCE(-SUM(amount), 0) FROM ledger
          WHERE user_id = ${u} AND type = 'bet' AND created_at >= ${s}) + ${d} <= ${stake})`;
}

async function wagerable(env: Env, userId: string, balance: number) {
  if (getLimits(env).wagerFreeSunOnly !== 1) return balance;
  const r = await env.DB.prepare(`SELECT ${paidLeftSql('?1')} AS paid`)
    .bind(userId)
    .first<{ paid: number }>();
  return Math.max(0, balance - (r?.paid ?? 0));
}

/** 弄清楚为什么没扣成：余额不足、充值 Sun 不能押注，还是到了每日上限。 */
async function whyRejected(env: Env, userId: string, debit: number, now: number): Promise<never> {
  const u = await getUser(env.DB, userId);
  if (u.status !== 'active') throw new ApiError('FORBIDDEN', 'account disabled');
  if (u.balance < debit)
    throw new ApiError('INSUFFICIENT', 'not enough Sun', { balance: u.balance, price: debit });
  const free = await wagerable(env, userId, u.balance);
  if (free < debit)
    throw new ApiError('WAGER_FUNDS', 'purchased Sun cannot be used for prediction games', {
      balance: u.balance,
      wagerable: free,
      price: debit,
    });
  const limits = getLimits(env);
  const usage = await usageToday(env.DB, userId, dayStartOf(limits, now));
  throw new ApiError('DAILY_LIMIT', 'daily wager limit reached', {
    balance: u.balance,
    ...usage,
    dailyLossCap: limits.wagerDailyLossCap,
    dailyStakeCap: limits.wagerDailyStakeCap,
  });
}

function guard(env: Env, cfg: WagerConfig) {
  if (getLimits(env).wagerEnabled !== 1 || !cfg.enabled)
    throw new ApiError('WAGER_DISABLED', 'this game is closed for now');
}

export interface StartInput {
  gameId: string;
  clientRoundId: string;
  params: unknown;
}

export async function startRound(
  env: Env,
  userId: string,
  input: StartInput,
  now: number,
  country?: string,
) {
  const db = env.DB;
  guardRegion(env, country);
  const rules = rulesOr404(input.gameId);

  const dup = await findBy(db, 'user_id = ? AND client_round_id = ?', userId, input.clientRoundId);
  if (dup) {
    if (dup.game_id !== input.gameId)
      throw new ApiError('ORDER_MISMATCH', 'clientRoundId was already used for another game');
    return viewOf(db, dup);
  }
  // 有没结束的局就接着玩那一局（防止靠「开新局」躲开一个不想要的局面）
  const open = await findBy(
    db,
    `user_id = ? AND game_id = ? AND status = 'open'`,
    userId,
    input.gameId,
  );
  if (open) return viewOf(db, open, { resumed: true });

  const cfg = await wagerConfig(db, input.gameId);
  guard(env, cfg);
  const step = run(() => rules.create(input.params, cfg, cryptoRng()));
  const limits = getLimits(env);
  const dayStart = dayStartOf(limits, now);
  const id = `g_${uuid()}`;
  const status = step.done ? 'settled' : 'open';

  const stmts = [
    db
      .prepare(
        `INSERT INTO rounds (id, user_id, game_id, client_round_id, seq, status, stake, payout, state, created_at, updated_at)
         SELECT ?1, ?2, ?3, ?4, 0, ?5, ?6, ?7, ?8, ?9, ?9
         WHERE ${capsSql('?2', '?6', '?10', '?11', '?12', '?13')}
         ON CONFLICT DO NOTHING`,
      )
      .bind(
        id,
        userId,
        input.gameId,
        input.clientRoundId,
        status,
        step.debit,
        step.payout,
        JSON.stringify(step.state),
        now,
        dayStart,
        limits.wagerDailyLossCap,
        limits.wagerDailyStakeCap,
        limits.wagerFreeSunOnly,
      ),
    ...money(
      db,
      userId,
      id,
      `${id}:0`,
      input.gameId,
      step,
      now,
      `EXISTS (SELECT 1 FROM rounds WHERE id = '${id}')`,
    ),
  ];
  const res = await db.batch(stmts);
  if (res[0]?.meta.changes === 1) {
    const r = (await findBy(db, 'id = ?', id))!;
    return viewOf(db, r);
  }
  const raced = await findBy(
    db,
    'user_id = ? AND client_round_id = ?',
    userId,
    input.clientRoundId,
  );
  if (raced) return viewOf(db, raced);
  const openNow = await findBy(
    db,
    `user_id = ? AND game_id = ? AND status = 'open'`,
    userId,
    input.gameId,
  );
  if (openNow) return viewOf(db, openNow, { resumed: true });
  return whyRejected(env, userId, step.debit, now);
}

/**
 * 一步的资金变动：扣押注、派奖、写账本。全部以 `cond`（这一步确实已经记下）为前提。
 * cond 里只拼进服务端生成的 id，不含用户输入。
 */
function money(
  db: D1Database,
  userId: string,
  roundId: string,
  ref: string,
  gameId: string,
  step: Step<unknown>,
  now: number,
  cond: string,
) {
  const out: D1PreparedStatement[] = [];
  if (step.debit === 0 && step.payout === 0) return out;
  out.push(
    db
      // 下注和买道具一样给经验（用户定：竞猜也算，不设限制）。比例直接读设置表，省一次往返
      .prepare(
        `UPDATE users SET balance = balance - ?2 + ?3,
           xp = xp + CAST((?2 * COALESCE((SELECT json_extract(value, '$.xpPer1000') FROM app_settings
                                     WHERE key = 'economy'), ${DEFAULTS.economy.xpPer1000})) / 1000 AS INTEGER)
         WHERE id = ?1 AND ${cond}`,
      )
      .bind(userId, step.debit, step.payout),
  );
  if (step.debit > 0)
    out.push(
      db
        .prepare(
          `INSERT INTO ledger (user_id, type, amount, balance_after, ref, game_id, note, created_at)
           SELECT id, 'bet', -?2, balance - ?3, ?4, ?5, ?6, ?7 FROM users WHERE id = ?1 AND ${cond}`,
        )
        .bind(userId, step.debit, step.payout, ref, gameId, roundId, now),
    );
  if (step.payout > 0)
    out.push(
      db
        .prepare(
          `INSERT INTO ledger (user_id, type, amount, balance_after, ref, game_id, note, created_at)
           SELECT id, 'win', ?2, balance, ?3, ?4, ?5, ?6 FROM users WHERE id = ?1 AND ${cond}`,
        )
        .bind(userId, step.payout, ref, gameId, roundId, now),
    );
  return out;
}

export interface ActInput {
  gameId: string;
  roundId: string;
  actionId: string;
  seq: number;
  action: unknown;
}

export async function actRound(
  env: Env,
  userId: string,
  input: ActInput,
  now: number,
  country?: string,
) {
  const db = env.DB;
  const rules = rulesOr404(input.gameId);
  // 这两个 id 会拼进 SQL 条件，只允许安全字符（路由层也校验过）
  if (
    !/^[A-Za-z0-9_.:-]{8,100}$/.test(input.actionId) ||
    !/^[A-Za-z0-9_.:-]{8,100}$/.test(input.roundId)
  )
    throw new ApiError('BAD_REQUEST', 'bad id');
  // 对局、是否已经走过这一步、玩法配置：三条查询放进同一个 batch，只跑一趟数据库
  // （以前是一条接一条，每条都要往返一次；Worker 和 D1 不在同一个地方时，这就是玩家感到的“卡一下”）
  const [roundQ, doneQ, cfgQ] = await db.batch<Record<string, unknown>>([
    db.prepare('SELECT * FROM rounds WHERE id = ? AND user_id = ?').bind(input.roundId, userId),
    db
      .prepare('SELECT seq FROM round_actions WHERE round_id = ? AND action_id = ?')
      .bind(input.roundId, input.actionId),
    db.prepare('SELECT config FROM wager_games WHERE game_id = ?').bind(input.gameId),
  ]);
  const r = roundQ?.results[0] as unknown as RoundRow | undefined;
  if (!r || r.game_id !== input.gameId) throw new ApiError('NOT_FOUND', 'round not found');

  if (doneQ?.results[0]) return viewOf(db, r);
  if (r.status !== 'open' || r.seq !== input.seq)
    throw new ApiError('ROUND_CONFLICT', 'round has moved on; reload it', { seq: r.seq });

  const cfgRow = cfgQ?.results[0] as { config: string } | undefined;
  const cfg = cfgRow ? mergeConfig(rules.defaults, JSON.parse(cfgRow.config)) : rules.defaults;
  // 已经开始的局可以下完（避免卡住玩家的奖池），只有新增押注才看开关
  const step = run(() => rules.act(JSON.parse(r.state), input.action, cfg, cryptoRng()));
  // 新增押注才拦；已经押下的局（比如 Hi-Lo 收手）允许在任何地区收尾，避免吞掉玩家的奖池
  if (step.debit > 0) {
    guard(env, cfg);
    guardRegion(env, country);
  }
  const limits = getLimits(env);
  const dayStart = dayStartOf(limits, now);
  const next = r.seq + 1;
  // round_id 来自数据库（服务端生成），可以安全地拼进条件
  const cond = `EXISTS (SELECT 1 FROM round_actions WHERE round_id = '${r.id}' AND seq = ${next} AND action_id = '${input.actionId}')`;

  const res = await db.batch([
    db
      .prepare(
        `INSERT INTO round_actions (round_id, action_id, seq, debit, payout, created_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6
         WHERE EXISTS (SELECT 1 FROM rounds WHERE id = ?1 AND seq = ?3 - 1 AND status = 'open')
           AND ${capsSql('?7', '?4', '?8', '?9', '?10', '?11')}
         ON CONFLICT DO NOTHING`,
      )
      .bind(
        r.id,
        input.actionId,
        next,
        step.debit,
        step.payout,
        now,
        userId,
        dayStart,
        limits.wagerDailyLossCap,
        limits.wagerDailyStakeCap,
        limits.wagerFreeSunOnly,
      ),
    db
      .prepare(
        `UPDATE rounds SET seq = ?2, state = ?3, stake = stake + ?4, payout = payout + ?5,
           status = ?6, updated_at = ?7
         WHERE id = ?1 AND seq = ?2 - 1 AND ${cond}`,
      )
      .bind(
        r.id,
        next,
        JSON.stringify(step.state),
        step.debit,
        step.payout,
        step.done ? 'settled' : 'open',
        now,
      ),
    ...money(db, userId, r.id, `${r.id}:${next}`, r.game_id, step, now, cond),
    // 走完这一步后的对局和余额也在同一趟里读回来，成功时不用再查两次
    db.prepare('SELECT * FROM rounds WHERE id = ?').bind(r.id),
    db.prepare('SELECT balance FROM users WHERE id = ?').bind(userId),
  ]);
  if (res[0]?.meta.changes === 1) {
    const after = res[res.length - 2]?.results[0] as unknown as RoundRow | undefined;
    const bal = res[res.length - 1]?.results[0] as { balance: number } | undefined;
    if (after && bal) return viewOf(db, after, {}, bal.balance);
    return viewOf(db, (await findBy(db, 'id = ?', r.id))!);
  }

  // 没走成：同一个 actionId 的并发请求抢先了 / 状态变了 / 钱不够或到上限
  const raced = await db
    .prepare('SELECT seq FROM round_actions WHERE round_id = ? AND action_id = ?')
    .bind(r.id, input.actionId)
    .first();
  const now2 = (await findBy(db, 'id = ?', r.id))!;
  if (raced) return viewOf(db, now2);
  if (now2.seq !== r.seq || now2.status !== 'open')
    throw new ApiError('ROUND_CONFLICT', 'round has moved on; reload it', { seq: now2.seq });
  return whyRejected(env, userId, step.debit, now);
}
