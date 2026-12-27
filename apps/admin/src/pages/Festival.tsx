import { useEffect, useState } from 'react';
import { api, download, fmt, fmtTime, toCsv } from '../api';
import { Status, useLoad, type PageProps } from './common';

// 节日活动·砸金蛋。参数存在 sun-api 的 app_settings 表（key = festival），大厅读 GET /v1/promo（最多缓存 1 分钟）。
// 默认关：关着时大厅不显示入口。概率加起来不是 100% 服务端不让保存。

interface Prize {
  id: string;
  nameEn: string;
  nameHi: string;
  kind: 'sun' | 'item' | 'digital';
  amount: number;
  pct: number;
  stock: number;
  big: boolean;
  /** 兑奖链接（可空，https://）：中奖贺卡上的「领奖」按钮打开它 */
  claimUrl?: string;
  /** 线上奖品用 Bitrefill 发放时的商品 id 和面额（package_id），只在后台用 */
  bitrefillProduct?: string;
  bitrefillPackage?: string;
}
interface Festival {
  enabled: boolean;
  eventId: string;
  titleEn: string;
  titleHi: string;
  startAt: number;
  endAt: number;
  playsPerHammer: number;
  firstPlayHammer?: boolean;
  videosPerHammer: number;
  playHammersPerDay?: number;
  videoHammersPerDay?: number;
  shareHammers?: number;
  freeHammers: number;
  hammersPerDay: number;
  registeredOnly: boolean;
  oneDevice: boolean;
  dailyBudget: number;
  prizesPerDay?: number;
  ipPrizes?: number;
  ipPrizeDays?: number;
  testIds: string[];
  prizes: Prize[];
  showcase?: Show[];
}
interface Sum {
  draws: number;
  players: number;
  sun: number;
}
interface Stats {
  eventId: string;
  phase: 'off' | 'soon' | 'live' | 'ended';
  dailyBudget: number;
  today: Sum;
  total: Sum;
  byPrize: Record<string, number>;
}
interface Draw {
  id: string;
  playerId: string | null;
  nickname: string | null;
  prizeId: string;
  amount: number;
  rolled: string | null;
  at: number;
}

const num = (s: string) => Number(s.replace(/[,_\s]/g, '')) || 0;
const IST = 330 * 60_000;
/** 时间一律按印度时间填，和管理员电脑的时区无关 */
export const toIst = (ms: number) => (ms ? new Date(ms + IST).toISOString().slice(0, 16) : '');
export const fromIst = (s: string) => (s ? Date.parse(`${s}:00.000Z`) - IST : 0);
/** 概率合计（百分比，两位小数） */
/** 未砸中展示奖品：砸开后其余五个蛋里显示的东西，只管展示 */
interface Show {
  kind: 'sun' | 'gift';
  nameEn: string;
  nameHi: string;
  amount: number;
}

export const pctTotal = (prizes: { pct: number }[]) =>
  prizes.reduce((n, p) => n + Math.round(p.pct * 100), 0) / 100;
/** 平均每砸一次发多少阳光 */
export const avgSun = (prizes: { pct: number; amount: number }[]) =>
  Math.round(prizes.reduce((n, p) => n + (p.pct / 100) * p.amount, 0));

const PHASE = { off: '已关闭', soon: '未开始', live: '进行中', ended: '已结束' };

export function FestivalSettings({ conn }: PageProps) {
  const load = useLoad<{ festival?: Festival }>(conn, '/admin/settings');
  const stats = useLoad<Stats>(conn, '/admin/festival/stats');
  const [bigOnly, setBigOnly] = useState(false);
  const draws = useLoad<{ items: Draw[] }>(
    conn,
    `/admin/festival/draws?limit=100${bigOnly ? '&big=1' : ''}`,
  );
  const [f, setF] = useState<Festival | null>(null);
  const [tests, setTests] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (load.data?.festival) {
      setF(load.data.festival);
      setTests(load.data.festival.testIds.join(', '));
    }
  }, [load.data]);

  if (load.data && !load.data.festival)
    return <p className="muted">服务端还是旧版，没有节日活动。等服务端更新后再打开这一页。</p>;
  if (!f) return <Status {...load} />;

  const total = pctTotal(f.prizes);
  const prize = (i: number, patch: Partial<Prize>) =>
    setF({ ...f, prizes: f.prizes.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  const show = (i: number, patch: Partial<Show>) =>
    setF({ ...f, showcase: (f.showcase ?? []).map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const addPrize = () => {
    let n = f.prizes.length + 1;
    while (f.prizes.some((p) => p.id === `p${n}`)) n++;
    setF({
      ...f,
      prizes: [
        ...f.prizes,
        {
          id: `p${n}`,
          nameEn: '',
          nameHi: '',
          kind: 'sun',
          amount: 10_000,
          pct: 0,
          stock: 0,
          big: false,
        },
      ],
    });
  };
  const save = async () => {
    setMsg(null);
    try {
      const testIds = tests
        .split(/[\s,，]+/)
        .map((x) => x.trim())
        .filter(Boolean);
      const v = await api<Festival>(conn, 'PUT', '/admin/settings/festival', { ...f, testIds });
      setF(v);
      setTests(v.testIds.join(', '));
      setMsg({ ok: true, text: '已保存，大厅约 1 分钟内生效' });
      void stats.reload();
      void draws.reload();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };
  const nameOf = (id: string) => f.prizes.find((p) => p.id === id)?.nameEn || id;

  return (
    <>
      <section className="card">
        <h2>节日活动 · 砸金蛋</h2>
        <p className="muted small">
          打开后，首页 logo 旁边出现金蛋入口；关闭、没到开始时间或过了结束时间，入口自动消失。
          玩家玩完几局、或在任务大厅看完几条视频得一把锤子，砸一次按下面的概率出一个奖，阳光当场进钱包。
          所有结果由服务器决定，时间按服务器的印度时间算。
        </p>
        {stats.data && (
          <div className="tiles">
            <div className="tile">
              <span className="muted small">状态</span>
              <b>{PHASE[stats.data.phase]}</b>
            </div>
            <div className="tile">
              <span className="muted small">今天已发阳光 / 每日预算</span>
              <b>
                {fmt(stats.data.today.sun)} /{' '}
                {stats.data.dailyBudget ? fmt(stats.data.dailyBudget) : '不限'}
              </b>
            </div>
            <div className="tile">
              <span className="muted small">今天砸蛋次数 / 人数</span>
              <b>
                {fmt(stats.data.today.draws)} / {fmt(stats.data.today.players)}
              </b>
            </div>
            <div className="tile">
              <span className="muted small">本期累计发出 / 次数 / 人数</span>
              <b>
                {fmt(stats.data.total.sun)} / {fmt(stats.data.total.draws)} /{' '}
                {fmt(stats.data.total.players)}
              </b>
            </div>
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="row">
            <label className="check">
              <input
                type="checkbox"
                checked={f.enabled}
                onChange={(e) => setF({ ...f, enabled: e.target.checked })}
              />{' '}
              开启活动（总开关）
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={f.registeredOnly}
                onChange={(e) => setF({ ...f, registeredOnly: e.target.checked })}
              />{' '}
              只有注册账号能砸
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={f.oneDevice}
                onChange={(e) => setF({ ...f, oneDevice: e.target.checked })}
              />{' '}
              同一台手机每天只算一个账号
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={f.firstPlayHammer ?? true}
                onChange={(e) => setF({ ...f, firstPlayHammer: e.target.checked })}
              />{' '}
              每天玩完第 1 局先给 1 把锤子
            </label>
          </div>
          <div className="tiles fest-form">
            <label>
              活动名（英语）
              <input
                value={f.titleEn}
                maxLength={40}
                onChange={(e) => setF({ ...f, titleEn: e.target.value })}
              />
            </label>
            <label>
              活动名（印地语）
              <input
                value={f.titleHi}
                maxLength={40}
                onChange={(e) => setF({ ...f, titleHi: e.target.value })}
              />
            </label>
            <label>
              开始时间（印度时间，空 = 不限）
              <input
                type="datetime-local"
                value={toIst(f.startAt)}
                onChange={(e) => setF({ ...f, startAt: fromIst(e.target.value) })}
              />
            </label>
            <label>
              结束时间（印度时间，空 = 不限）
              <input
                type="datetime-local"
                value={toIst(f.endAt)}
                onChange={(e) => setF({ ...f, endAt: fromIst(e.target.value) })}
              />
            </label>
            <label>
              每玩完几局得一把锤子（勾了首局先给时，从第 2 局起算）
              <input
                inputMode="numeric"
                value={f.playsPerHammer}
                onChange={(e) => setF({ ...f, playsPerHammer: num(e.target.value) })}
              />
            </label>
            <label>
              每看完几条视频得一把锤子（0 = 不给）
              <input
                inputMode="numeric"
                value={f.videosPerHammer}
                onChange={(e) => setF({ ...f, videosPerHammer: num(e.target.value) })}
              />
            </label>
            <label>
              每天靠玩游戏最多得几把（0 = 不限）
              <input
                inputMode="numeric"
                value={f.playHammersPerDay ?? 5}
                onChange={(e) => setF({ ...f, playHammersPerDay: num(e.target.value) })}
              />
            </label>
            <label>
              每天靠看视频最多得几把（0 = 不限）
              <input
                inputMode="numeric"
                value={f.videoHammersPerDay ?? 3}
                onChange={(e) => setF({ ...f, videoHammersPerDay: num(e.target.value) })}
              />
            </label>
            <label>
              每天转发一次给几把（0 = 不给）
              <input
                inputMode="numeric"
                value={f.shareHammers ?? 2}
                onChange={(e) => setF({ ...f, shareHammers: num(e.target.value) })}
              />
            </label>
            <label>
              每天白送几把（不用玩）
              <input
                inputMode="numeric"
                value={f.freeHammers}
                onChange={(e) => setF({ ...f, freeHammers: num(e.target.value) })}
              />
            </label>
            <label>
              每人每天最多砸几次（各种来源加起来）
              <input
                inputMode="numeric"
                value={f.hammersPerDay}
                onChange={(e) => setF({ ...f, hammersPerDay: num(e.target.value) })}
              />
            </label>
            <label>
              全站每天最多发多少阳光（0 = 不限）
              <input
                inputMode="numeric"
                value={fmt(f.dailyBudget)}
                onChange={(e) => setF({ ...f, dailyBudget: num(e.target.value) })}
              />
            </label>
            <label>
              每人每天最多中几个实物/线上奖品（0 = 不限，阳光不受限）
              <input
                inputMode="numeric"
                value={f.prizesPerDay ?? 1}
                onChange={(e) => setF({ ...f, prizesPerDay: num(e.target.value) })}
              />
            </label>
            <label>
              同一个 IP 最多中几个实物/线上奖品（0 = 不限，换账号也算）
              <input
                inputMode="numeric"
                value={f.ipPrizes ?? 2}
                onChange={(e) => setF({ ...f, ipPrizes: num(e.target.value) })}
              />
            </label>
            <label>
              同一个 IP 最后一次中奖品后，过几天重新计数
              <input
                inputMode="numeric"
                value={f.ipPrizeDays ?? 2}
                onChange={(e) => setF({ ...f, ipPrizeDays: num(e.target.value) })}
              />
            </label>
            <label>
              本期编号（换一期就改，次数和库存从头算）
              <input
                value={f.eventId}
                maxLength={24}
                onChange={(e) => setF({ ...f, eventId: e.target.value })}
              />
            </label>
            <label>
              测试账号的玩家 ID（逗号分开，活动关着也能砸）
              <input
                value={tests}
                placeholder="例如 12345678"
                onChange={(e) => setTests(e.target.value)}
              />
            </label>
          </div>

          <h3>奖池</h3>
          <p className="muted small">
            概率加起来必须正好 100%。库存 0 =
            不限量，至少留一个不限量的奖：限量奖出完、或当天预算用完后，
            玩家拿到的是不限量里金额最小的那个（保底奖）。玩家在活动页能看到每个奖的概率。
            类型选「实物」的奖不发阳光：玩家中奖后在活动页填收货信息，你在下面「奖品发放」里看到后发货。
            类型选「线上奖品」（会员月卡、话费充值等）时，玩家只填要充值的账号或手机号，你充值后标记已发放，也可以把兑换码填进去给玩家看。
            这两种都必须填库存（至少 1），出完就不会再中。 「兑奖链接」可以不填：填了（必须以
            https:// 开头）以后，玩家中这个奖时贺卡上的「领奖」按钮会打开这个链接， 比如客服的
            WhatsApp、Telegram 或领奖表单；链接只给中奖的人看。
          </p>
          <div className="scroll">
            <table className="fest-prizes">
              <thead>
                <tr>
                  <th>编号</th>
                  <th>名字（英语）</th>
                  <th>名字（印地语）</th>
                  <th>类型</th>
                  <th>阳光</th>
                  <th>概率 %</th>
                  <th>库存</th>
                  <th>已出</th>
                  <th>大奖</th>
                  <th>兑奖链接（可空）/ Bitrefill</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {f.prizes.map((p, i) => (
                  <tr key={i}>
                    <td>
                      <input
                        value={p.id}
                        size={6}
                        maxLength={24}
                        onChange={(e) => prize(i, { id: e.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        value={p.nameEn}
                        maxLength={40}
                        onChange={(e) => prize(i, { nameEn: e.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        value={p.nameHi}
                        maxLength={40}
                        onChange={(e) => prize(i, { nameHi: e.target.value })}
                      />
                    </td>
                    <td>
                      <select
                        value={p.kind}
                        onChange={(e) =>
                          prize(
                            i,
                            e.target.value === 'item' || e.target.value === 'digital'
                              ? {
                                  kind: e.target.value,
                                  amount: 0,
                                  stock: Math.max(1, p.stock),
                                  big: true,
                                }
                              : { kind: 'sun', amount: p.amount || 10_000 },
                          )
                        }
                      >
                        <option value="sun">阳光</option>
                        <option value="item">实物</option>
                        <option value="digital">线上奖品</option>
                      </select>
                    </td>
                    <td>
                      {p.kind !== 'sun' ? (
                        <span className="muted small">
                          {p.kind === 'item' ? '填地址后发货' : '填账号后充值'}
                        </span>
                      ) : (
                        <input
                          inputMode="numeric"
                          size={10}
                          value={fmt(p.amount)}
                          onChange={(e) => prize(i, { amount: num(e.target.value) })}
                        />
                      )}
                    </td>
                    <td>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        max={100}
                        style={{ width: 90 }}
                        value={p.pct}
                        onChange={(e) => prize(i, { pct: Number(e.target.value) || 0 })}
                      />
                    </td>
                    <td>
                      <input
                        inputMode="numeric"
                        size={8}
                        value={p.stock}
                        onChange={(e) => prize(i, { stock: num(e.target.value) })}
                      />
                    </td>
                    <td>{fmt(stats.data?.byPrize[p.id] ?? 0)}</td>
                    <td>
                      <input
                        type="checkbox"
                        checked={p.big}
                        onChange={(e) => prize(i, { big: e.target.checked })}
                      />
                    </td>
                    <td>
                      <input
                        size={18}
                        placeholder="https://…"
                        value={p.claimUrl ?? ''}
                        maxLength={300}
                        onChange={(e) => prize(i, { claimUrl: e.target.value.trim() })}
                      />
                      {p.kind === 'digital' && (
                        <div className="fest-bitrefill-cfg">
                          <input
                            size={18}
                            placeholder="Bitrefill 商品 id"
                            title="Bitrefill 商品 id，例如 jio-india（可在下面「Bitrefill 商品」里搜索后一键填入）"
                            value={p.bitrefillProduct ?? ''}
                            maxLength={120}
                            onChange={(e) => prize(i, { bitrefillProduct: e.target.value.trim() })}
                          />
                          <input
                            size={18}
                            placeholder="面额 package_id"
                            title="固定面额填 package_id（例如 jio-india<&>199），任意面额的商品填数字"
                            value={p.bitrefillPackage ?? ''}
                            maxLength={120}
                            onChange={(e) => prize(i, { bitrefillPackage: e.target.value.trim() })}
                          />
                        </div>
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        disabled={f.prizes.length <= 1}
                        onClick={() => setF({ ...f, prizes: f.prizes.filter((_, j) => j !== i) })}
                      >
                        删除
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row">
            <button type="button" onClick={addPrize} disabled={f.prizes.length >= 12}>
              加一个奖
            </button>
            <span className={total === 100 ? 'ok' : 'error'} data-testid="pct-total">
              概率合计 {total}%{total === 100 ? '' : '（要等于 100% 才能保存）'}
            </span>
            <span className="muted small">
              平均每砸一次发 {fmt(avgSun(f.prizes))} 阳光；每人每天最多约{' '}
              {fmt(avgSun(f.prizes) * f.hammersPerDay)}
            </span>
          </div>
          <h3>未砸中展示奖品</h3>
          <p className="muted small">
            玩家砸开一个蛋后，其余五个暗色的蛋从这张表里随机挑着显示。只管展示，不影响中奖结果和概率。空着时显示上面奖池里别的奖。请只填玩家真的能中到的奖品，展示中不到的奖品会误导玩家。
          </p>
          <div className="table-wrap">
            <table className="fest-prizes" data-testid="showcase-table">
              <thead>
                <tr>
                  <th>类型</th>
                  <th>英文名</th>
                  <th>印地语名（可空）</th>
                  <th>阳光数量</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {(f.showcase ?? []).map((x, i) => (
                  <tr key={i}>
                    <td>
                      <select
                        value={x.kind}
                        onChange={(e) => show(i, { kind: e.target.value as Show['kind'] })}
                      >
                        <option value="gift">礼品</option>
                        <option value="sun">阳光</option>
                      </select>
                    </td>
                    <td>
                      <input
                        value={x.nameEn}
                        maxLength={40}
                        placeholder={x.kind === 'sun' ? '可空' : 'Amazon Prime (1 Month)'}
                        onChange={(e) => show(i, { nameEn: e.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        value={x.nameHi}
                        maxLength={40}
                        onChange={(e) => show(i, { nameHi: e.target.value })}
                      />
                    </td>
                    <td>
                      {x.kind === 'sun' ? (
                        <input
                          inputMode="numeric"
                          value={fmt(x.amount)}
                          onChange={(e) => show(i, { amount: num(e.target.value) })}
                        />
                      ) : (
                        <span className="muted">不用填</span>
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() =>
                          setF({ ...f, showcase: (f.showcase ?? []).filter((_, j) => j !== i) })
                        }
                      >
                        删除
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row">
            <button
              type="button"
              data-testid="showcase-add"
              disabled={(f.showcase ?? []).length >= 20}
              onClick={() =>
                setF({
                  ...f,
                  showcase: [
                    ...(f.showcase ?? []),
                    { kind: 'gift', nameEn: '', nameHi: '', amount: 0 },
                  ],
                })
              }
            >
              加一个展示奖品
            </button>
          </div>
          <BitrefillCatalog
            conn={conn}
            prizes={f.prizes}
            onPick={(i, productId, pkg) =>
              prize(i, { bitrefillProduct: productId, bitrefillPackage: pkg })
            }
          />
          <div className="row">
            <button className="primary" disabled={total !== 100}>
              保存节日活动
            </button>
            {msg && <span className={msg.ok ? 'ok' : 'error'}>{msg.text}</span>}
          </div>
        </form>
      </section>

      <Claims conn={conn} />

      <section className="card">
        <h2>中奖记录（本期最近 100 条）</h2>
        <div className="row">
          <label className="check">
            <input
              type="checkbox"
              checked={bigOnly}
              onChange={(e) => setBigOnly(e.target.checked)}
            />{' '}
            只看大奖
          </label>
          <button type="button" onClick={() => void draws.reload()}>
            刷新
          </button>
        </div>
        <Status {...draws} />
        {draws.data && !draws.data.items.length && <p className="muted">还没有人砸过。</p>}
        {!!draws.data?.items.length && (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>时间</th>
                  <th>玩家 ID</th>
                  <th>昵称</th>
                  <th>奖品</th>
                  <th>阳光</th>
                  <th>备注</th>
                </tr>
              </thead>
              <tbody>
                {draws.data.items.map((d) => (
                  <tr key={d.id}>
                    <td>{fmtTime(d.at)}</td>
                    <td>{d.playerId ?? '—'}</td>
                    <td>{d.nickname ?? '—'}</td>
                    <td>{nameOf(d.prizeId)}</td>
                    <td>{fmt(d.amount)}</td>
                    <td className="muted small">
                      {d.rolled ? `原本抽到 ${nameOf(d.rolled)}，已换保底奖` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

interface Claim {
  id: string;
  /** item 实物；digital 线上奖品（name = 充值账号，line1 = 玩家备注） */
  kind?: string | null;
  playerId: string | null;
  nickname: string | null;
  eventId: string;
  prizeEn: string;
  status: 'pending' | 'submitted' | 'shipped' | 'rejected';
  name: string | null;
  phone: string | null;
  line1: string | null;
  line2: string | null;
  city: string | null;
  state: string | null;
  pin: string | null;
  tracking: string | null;
  note: string | null;
  at: number;
  submittedAt: number | null;
  /** 线上奖品：奖品设置里配的 Bitrefill 商品，和已经下过的订单 */
  bitrefillProduct?: string;
  bitrefillPackage?: string;
  bitrefill?: BitrefillOrder | null;
}
interface BitrefillOrder {
  status: 'quoted' | 'paying' | 'pending' | 'delivered' | 'failed';
  productId: string;
  package: string;
  price: string | null;
  error: string | null;
  updatedAt: number;
}
const BR_STATUS: Record<BitrefillOrder['status'], string> = {
  quoted: '已报价，没付款',
  paying: '已发出付款，等 Bitrefill 确认',
  pending: '已付款，等到账',
  delivered: '已到账',
  failed: '失败',
};
interface Quote {
  invoiceId: string;
  product: { id: string; name: string; currency: string };
  amount: number | null;
  /** Bitrefill 的面额说明，例如 "₹7.47 Talktime Top-Up"（Jio ₹10 实际到账约 ₹7.47 话费） */
  label: string;
  priceUsd: number;
  phone: string;
  account: string;
  operators: string[] | null;
  operatorMismatch: boolean;
}
const CLAIM_STATUS = {
  pending: '等玩家填信息',
  submitted: '待发放',
  shipped: '已发放',
  rejected: '已拒绝',
};
export const addressLine = (c: Pick<Claim, 'line1' | 'line2' | 'city' | 'state' | 'pin'>) =>
  [c.line1, c.line2, c.city, c.state, c.pin].filter(Boolean).join(', ');

/** 实物发放：玩家中了实物奖并填了收货信息后出现在这里。 */
function Claims({ conn }: PageProps) {
  const [status, setStatus] = useState<'' | Claim['status']>('submitted');
  const load = useLoad<{ items: Claim[]; counts: Record<string, number>; bitrefill?: boolean }>(
    conn,
    `/admin/festival/claims${status ? `?status=${status}` : ''}`,
  );
  const [edit, setEdit] = useState<Record<string, { tracking: string; note: string }>>({});
  const [msg, setMsg] = useState('');
  const field = (c: Claim) => edit[c.id] ?? { tracking: c.tracking ?? '', note: c.note ?? '' };
  const act = async (c: Claim, next: 'shipped' | 'rejected' | 'submitted') => {
    setMsg('');
    if (
      next === 'rejected' &&
      !window.confirm(`确定拒绝发放「${c.prizeEn}」给 ${c.playerId ?? ''}？`)
    )
      return;
    try {
      await api(conn, 'PUT', `/admin/festival/claims/${c.id}`, { status: next, ...field(c) });
      void load.reload();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  const [busy, setBusy] = useState('');
  /** 用 Bitrefill 发放：先报价（不花钱），确认后从 Bitrefill 余额扣钱下单 */
  /**
   * 用 Bitrefill 发放：①报价 = 在 Bitrefill 建一张未付款订单，拿到真实美元价（不花钱）；
   * ②你确认后只给这张订单付款一次（从 Bitrefill 美元余额扣，真钱）。
   */
  const sendBitrefill = async (c: Claim) => {
    setMsg('');
    setBusy(c.id);
    const quote = (phone?: string) =>
      api<Quote>(
        conn,
        'POST',
        `/admin/festival/claims/${c.id}/bitrefill/quote`,
        phone ? { phone } : {},
      );
    try {
      let q = await quote();
      if (q.phone) {
        const v = window.prompt(
          `话费充值号码（+91 加 10 位）。玩家填的是：${q.account}。确认或修改：`,
          q.phone,
        );
        if (v === null) return;
        if (v.trim() && v.trim() !== q.phone) q = await quote(v.trim());
      }
      const ops = q.operators?.length ? q.operators.join('、') : q.operators ? '查不到' : '没查成';
      const ok = window.confirm(
        `用 Bitrefill 给玩家 ${c.playerId ?? ''} 发「${c.prizeEn}」？\n\n` +
          `商品：${q.product.name}（${q.product.id}）\n` +
          `面额：₹${q.amount ?? '?'}${q.label && q.label !== String(q.amount) ? `（${q.label}）` : ''}\n` +
          `价格：${q.priceUsd} 美元（从 Bitrefill 美元余额扣，真钱，不能撤销）\n` +
          (q.phone
            ? `充值号码：${q.phone}\nBitrefill 查到的运营商：${ops}\n` +
              (q.operatorMismatch ? '⚠️ 号码的运营商和这个商品对不上，充值多半会失败！\n' : '')
            : '兑换码到账后会自动显示给玩家\n'),
      );
      if (!ok) {
        setMsg('没有付款。报价 30 分钟内有效，下次点会重新报价。');
        void load.reload();
        return;
      }
      const r = await api<{ status: string; delivered: boolean; error?: string }>(
        conn,
        'POST',
        `/admin/festival/claims/${c.id}/bitrefill`,
        { confirm: true, invoiceId: q.invoiceId },
      );
      setMsg(
        r.delivered
          ? '已到账，已自动标记已发放'
          : `已付款，等到账后点「查到账」${r.error ? `（${r.error}）` : ''}`,
      );
      void load.reload();
    } catch (e) {
      setMsg((e as Error).message);
      void load.reload();
    } finally {
      setBusy('');
    }
  };
  const refreshBitrefill = async (c: Claim) => {
    setMsg('');
    setBusy(c.id);
    try {
      const r = await api<{ delivered: boolean; status: string }>(
        conn,
        'POST',
        `/admin/festival/claims/${c.id}/bitrefill/refresh`,
      );
      setMsg(r.delivered ? '已到账，已自动标记已发放' : `还没到账（${r.status}）`);
      void load.reload();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy('');
    }
  };
  const clearBitrefill = async (c: Claim) => {
    if (
      !window.confirm(
        '只有在 Bitrefill 后台确认这笔没有扣钱（或已退款）时才作废。作废后可以重新报价下单。确定？',
      )
    )
      return;
    try {
      await api(conn, 'DELETE', `/admin/festival/claims/${c.id}/bitrefill`);
      void load.reload();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  const exportCsv = () => {
    const rows = (load.data?.items ?? []).map((c) => [
      fmtTime(c.at),
      c.playerId ?? '',
      c.prizeEn,
      c.kind === 'digital' ? '线上' : '实物',
      CLAIM_STATUS[c.status],
      c.name ?? '',
      c.phone ?? '',
      addressLine(c),
      c.tracking ?? '',
      c.note ?? '',
    ]);
    download(
      'festival-prizes.csv',
      toCsv([
        [
          '中奖时间',
          '玩家 ID',
          '奖品',
          '类型',
          '状态',
          '收货人或充值账号',
          '电话',
          '地址或玩家备注',
          '快递单号或兑换码',
          '备注',
        ],
        ...rows,
      ]),
    );
  };
  const n = load.data?.counts;
  return (
    <section className="card">
      <h2>奖品发放（实物和线上奖品）</h2>
      <p className="muted small">
        中奖记录绑定玩家账号，不能转给别人。玩家联系客服时报玩家 ID，在这里就能核对。
        「拒绝」时请在备注里写原因，玩家在活动页能看到备注和快递单号。线上奖品如果发的是兑换码，
        把兑换码填在「快递单号 / 兑换码」里再标记已发放，玩家就能看到。奖品表里配了 Bitrefill
        商品的线上奖品，可以点「用 Bitrefill 发放」：先报价（在 Bitrefill
        建未付款订单，显示美元价和号码运营商，不花钱），你确认后才付款一次（真钱），到账后兑换码自动填好并标记已发放。收货信息和充值账号只有这里能看到，玩家注销账号后会被清空。
      </p>
      <div className="row">
        {(['submitted', 'pending', 'shipped', 'rejected', ''] as const).map((k) => (
          <button
            key={k || 'all'}
            type="button"
            className={status === k ? 'tab on' : 'tab'}
            onClick={() => setStatus(k)}
          >
            {k ? `${CLAIM_STATUS[k]}${n ? `（${n[k] ?? 0}）` : ''}` : '全部'}
          </button>
        ))}
        <button type="button" onClick={() => void load.reload()}>
          刷新
        </button>
        <button type="button" onClick={exportCsv} disabled={!load.data?.items.length}>
          导出表格
        </button>
        {msg && <span className="error">{msg}</span>}
      </div>
      <Status {...load} />
      {load.error && (
        <p className="muted small">如果提示找不到表，说明线上还没建奖品发放的表（迁移 0031）。</p>
      )}
      {load.data && !load.data.items.length && <p className="muted">这一栏现在是空的。</p>}
      {!!load.data?.items.length && (
        <div className="scroll">
          <table className="fest-claims">
            <thead>
              <tr>
                <th>中奖时间</th>
                <th>玩家 ID</th>
                <th>奖品</th>
                <th>状态</th>
                <th>收货信息 / 充值账号</th>
                <th>快递单号 / 兑换码</th>
                <th>备注（玩家可见）</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {load.data.items.map((c) => (
                <tr key={c.id}>
                  <td>{fmtTime(c.at)}</td>
                  <td>
                    {c.playerId ?? '—'}
                    {c.nickname ? <div className="muted small">{c.nickname}</div> : null}
                  </td>
                  <td>
                    {c.prizeEn}
                    <div className="muted small">{c.kind === 'digital' ? '线上奖品' : '实物'}</div>
                  </td>
                  <td>
                    {CLAIM_STATUS[c.status]}
                    {c.bitrefill && (
                      <div
                        className={
                          c.bitrefill.status === 'delivered'
                            ? 'ok small'
                            : c.bitrefill.status !== 'failed'
                              ? 'muted small'
                              : 'error small'
                        }
                      >
                        Bitrefill：{BR_STATUS[c.bitrefill.status] ?? c.bitrefill.status}
                        {c.bitrefill.price ? ` · ${c.bitrefill.price}` : ''}
                        {c.bitrefill.error ? (
                          <div className="muted small">{c.bitrefill.error}</div>
                        ) : null}
                      </div>
                    )}
                  </td>
                  <td className="clip">
                    {c.name && c.kind === 'digital' ? (
                      <>
                        <div>账号：{c.name}</div>
                        {c.line1 ? <div className="muted small">{c.line1}</div> : null}
                      </>
                    ) : c.name ? (
                      <>
                        <div>
                          {c.name} · {c.phone}
                        </div>
                        <div className="muted small">{addressLine(c)}</div>
                      </>
                    ) : (
                      <span className="muted">还没填</span>
                    )}
                  </td>
                  <td>
                    <input
                      value={field(c).tracking}
                      maxLength={200}
                      onChange={(e) =>
                        setEdit({ ...edit, [c.id]: { ...field(c), tracking: e.target.value } })
                      }
                    />
                  </td>
                  <td>
                    <input
                      value={field(c).note}
                      maxLength={200}
                      onChange={(e) =>
                        setEdit({ ...edit, [c.id]: { ...field(c), note: e.target.value } })
                      }
                    />
                  </td>
                  <td>
                    {c.kind === 'digital' &&
                      load.data?.bitrefill &&
                      c.status === 'submitted' &&
                      (!c.bitrefill || ['quoted', 'failed'].includes(c.bitrefill.status)) && (
                        <button
                          type="button"
                          disabled={busy === c.id || !c.bitrefillProduct}
                          title={
                            c.bitrefillProduct
                              ? `${c.bitrefillProduct} · ${c.bitrefillPackage ?? ''}`
                              : '先在奖品表里给这个奖填 Bitrefill 商品和面额'
                          }
                          onClick={() => void sendBitrefill(c)}
                        >
                          用 Bitrefill 发放
                        </button>
                      )}
                    {(c.bitrefill?.status === 'paying' || c.bitrefill?.status === 'pending') && (
                      <button
                        type="button"
                        disabled={busy === c.id}
                        onClick={() => void refreshBitrefill(c)}
                      >
                        查到账
                      </button>
                    )}
                    {(c.bitrefill?.status === 'paying' || c.bitrefill?.status === 'pending') && (
                      <button
                        type="button"
                        title="付款满 1 小时还没结果、且在 Bitrefill 后台核对过没扣钱时才用"
                        onClick={() => void clearBitrefill(c)}
                      >
                        作废这笔
                      </button>
                    )}{' '}
                    {c.status !== 'shipped' && (
                      <button
                        type="button"
                        disabled={!c.name}
                        onClick={() => void act(c, 'shipped')}
                      >
                        标记已发放
                      </button>
                    )}{' '}
                    {c.status !== 'rejected' && c.status !== 'shipped' && (
                      <button type="button" onClick={() => void act(c, 'rejected')}>
                        拒绝
                      </button>
                    )}
                    {(c.status === 'shipped' || c.status === 'rejected') && !!c.name && (
                      <button type="button" onClick={() => void act(c, 'submitted')}>
                        退回待发放
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

interface BrProduct {
  id: string;
  name: string;
  country: string;
  currency: string;
  recipientType: string;
  inStock: boolean;
  packages: { id: string; amount: number | null; label: string; usd: number | null }[];
  range: { min: number; max: number; step: number } | null;
}

/** Bitrefill 商品目录：搜索（默认印度），点面额填到某个线上奖品上，再保存节日活动。 */
function BitrefillCatalog({
  conn,
  prizes,
  onPick,
}: PageProps & {
  prizes: Prize[];
  onPick: (index: number, productId: string, pkg: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const status = useLoad<{
    configured: boolean;
    balance?: number | string | null;
    currency?: string;
  }>(conn, open ? '/admin/bitrefill/status' : null);
  const [q, setQ] = useState('');
  const [country, setCountry] = useState('IN');
  const [phoneOnly, setPhoneOnly] = useState(true);
  const [res, setRes] = useState<{ items: BrProduct[]; total: number | null } | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const digital = prizes.map((p, i) => ({ p, i })).filter((x) => x.p.kind === 'digital');
  const [target, setTarget] = useState(-1);
  const to = target >= 0 ? target : (digital[0]?.i ?? -1);
  const search = async () => {
    setErr('');
    setLoading(true);
    try {
      const qs = new URLSearchParams({ country, phone: phoneOnly ? '1' : '0' });
      if (q.trim()) qs.set('q', q.trim());
      setRes(await api(conn, 'GET', `/admin/bitrefill/products?${qs}`));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  };
  return (
    <details
      className="fest-bitrefill"
      onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}
    >
      <summary>Bitrefill 商品（给线上奖品挑话费 / 礼品卡）</summary>
      <Status {...status} />
      {status.data && !status.data.configured && (
        <p className="error small">
          服务端还没配置 BITREFILL_API_KEY。在 Cloudflare 的 sun-api → 设置 →
          变量和机密里加一个「机密」类型的 BITREFILL_API_KEY 后才能用。
        </p>
      )}
      {status.data?.configured && (
        <p className="muted small">
          Bitrefill 美元余额：{String(status.data.balance ?? '?')}{' '}
          美元。下单只从美元余额扣，余额不够会失败（不会扣钱）。
        </p>
      )}
      {status.data?.configured && (
        <>
          <div className="row">
            <input
              placeholder="搜索，例如 jio、airtel、amazon、netflix"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void search();
                }
              }}
            />
            <label>
              国家{' '}
              <input
                size={3}
                maxLength={2}
                value={country}
                onChange={(e) => setCountry(e.target.value.toUpperCase())}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={phoneOnly}
                onChange={(e) => setPhoneOnly(e.target.checked)}
              />{' '}
              只看话费（不填关键词时）
            </label>
            <button type="button" onClick={() => void search()} disabled={loading}>
              {loading ? '搜索中…' : '搜索'}
            </button>
            <label>
              填到奖品{' '}
              <select value={to} onChange={(e) => setTarget(Number(e.target.value))}>
                {!digital.length && <option value={-1}>（先在上表加一个「线上奖品」）</option>}
                {digital.map(({ p, i }) => (
                  <option key={i} value={i}>
                    {p.id} · {p.nameEn || '未命名'}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {err && <p className="error">{err}</p>}
          {res && !res.items.length && <p className="muted">没有找到。</p>}
          {!!res?.items.length && (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>商品</th>
                    <th>商品 id</th>
                    <th>面额（点一下填到奖品）</th>
                  </tr>
                </thead>
                <tbody>
                  {res.items.map((p) => (
                    <tr key={p.id}>
                      <td>
                        {p.name}
                        <div className="muted small">
                          {p.country} · {p.currency}
                          {/phone/i.test(p.recipientType) ? ' · 话费充值（要手机号）' : ''}
                          {p.inStock ? '' : ' · 缺货'}
                        </div>
                      </td>
                      <td>
                        <code>{p.id}</code>
                      </td>
                      <td>
                        {p.packages.map((k) => (
                          <button
                            key={k.id}
                            type="button"
                            className="chip"
                            disabled={to < 0}
                            title={`${k.label} · package_id: ${k.id}`}
                            onClick={() => onPick(to, p.id, k.id)}
                          >
                            ₹{k.amount ?? '?'}
                            {k.label && k.label !== String(k.amount) ? ` · ${k.label}` : ''}
                            {k.usd !== null ? ` ≈ $${k.usd}` : ''}
                          </button>
                        ))}
                        {p.range && (
                          <span className="muted small">
                            {' '}
                            任意面额 {p.range.min}–{p.range.max}（在奖品表的面额里直接填数字）
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="muted small">
            点面额后记得点下面的「保存节日活动」。真实价格在「用 Bitrefill
            发放」报价时按美元给出，以那时为准。注意 Jio ₹10 那档实际到账约 ₹7.47 话费（Bitrefill
            写的是 “₹7.47 Talktime Top-Up”）。DramaPX 的个人账户实测：接口上只有 Jio 能买
            ₹10，Airtel ₹199 起、Vi 只有 ₹500、BSNL ₹58 起。
          </p>
        </>
      )}
    </details>
  );
}
