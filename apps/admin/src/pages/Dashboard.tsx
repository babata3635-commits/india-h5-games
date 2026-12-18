import { useState } from 'react';
import { fmt, ITEM_NAMES } from '../api';
import { Status, useLoad, type PageProps } from './common';

interface Day {
  date: string;
  redeemCount: number;
  redeemAmount: number;
  redeemUsers: number;
  spendCount: number;
  spendAmount: number;
  spendUsers: number;
}
interface Stats {
  days: number;
  daily: Day[];
  byGame: { gameId: string; n: number; total: number }[];
  byItem: { item: string; n: number; total: number }[];
  totals: {
    users: number;
    activeUsers: number;
    outstandingBalance: number;
    keysIssued: number;
    keysIssuedAmount: number;
    keysRedeemed: number;
    keysRedeemedAmount: number;
  };
}

const short = (n: number) =>
  n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}k` : String(n);

export function Dashboard({ conn }: PageProps) {
  const [days, setDays] = useState(14);
  const s = useLoad<Stats>(conn, `/admin/stats?days=${days}`);
  const d = s.data;
  const sum = (k: 'redeemAmount' | 'spendAmount') => d?.daily.reduce((n, x) => n + x[k], 0) ?? 0;

  return (
    <>
      <div className="row">
        {[7, 14, 30, 90].map((n) => (
          <button key={n} className={n === days ? 'tab on' : 'tab'} onClick={() => setDays(n)}>
            最近 {n} 天
          </button>
        ))}
        <button onClick={() => void s.reload()}>刷新</button>
        <span className="muted small">按印度时间分天</span>
      </div>
      <Status {...s} />
      {d && (
        <>
          <div className="tiles">
            <Tile name={`${days} 天兑换`} value={`☀${fmt(sum('redeemAmount'))}`} />
            <Tile name={`${days} 天消耗`} value={`☀${fmt(sum('spendAmount'))}`} />
            <Tile name="玩家手里的余额" value={`☀${fmt(d.totals.outstandingBalance)}`} />
            <Tile
              name="用户（活跃 / 总数）"
              value={`${fmt(d.totals.activeUsers)} / ${fmt(d.totals.users)}`}
            />
            <Tile
              name="Key（已兑换 / 已发）"
              value={`${fmt(d.totals.keysRedeemed)} / ${fmt(d.totals.keysIssued)}`}
              sub={`☀${fmt(d.totals.keysRedeemedAmount)} / ☀${fmt(d.totals.keysIssuedAmount)}`}
            />
          </div>

          <section className="card">
            <h2>每日兑换量与消耗量（Sun）</h2>
            <DailyChart daily={d.daily} />
          </section>

          <div className="two">
            <section className="card">
              <h2>消耗：按游戏</h2>
              <Bars rows={d.byGame.map((x) => ({ name: x.gameId, value: x.total, n: x.n }))} />
            </section>
            <section className="card">
              <h2>消耗：按道具</h2>
              <Bars
                rows={d.byItem.map((x) => ({
                  name: ITEM_NAMES[x.item] ?? x.item,
                  value: x.total,
                  n: x.n,
                }))}
              />
            </section>
          </div>

          <section className="card">
            <h2>每日明细</h2>
            <table>
              <thead>
                <tr>
                  <th>日期</th>
                  <th className="num">兑换 Sun</th>
                  <th className="num">兑换次数</th>
                  <th className="num">兑换人数</th>
                  <th className="num">消耗 Sun</th>
                  <th className="num">消耗次数</th>
                  <th className="num">消耗人数</th>
                </tr>
              </thead>
              <tbody>
                {[...d.daily].reverse().map((x) => (
                  <tr key={x.date}>
                    <td>{x.date}</td>
                    <td className="num">{fmt(x.redeemAmount)}</td>
                    <td className="num">{fmt(x.redeemCount)}</td>
                    <td className="num">{fmt(x.redeemUsers)}</td>
                    <td className="num">{fmt(x.spendAmount)}</td>
                    <td className="num">{fmt(x.spendCount)}</td>
                    <td className="num">{fmt(x.spendUsers)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </>
  );
}

function Tile({ name, value, sub }: { name: string; value: string; sub?: string }) {
  return (
    <div className="tile">
      <span>{name}</span>
      <b>{value}</b>
      {sub && <span className="small">{sub}</span>}
    </div>
  );
}

/** 两个系列共用一个 Y 轴（单位都是 Sun）。悬停看当天数值，下方有明细表。 */
function DailyChart({ daily }: { daily: Day[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 900;
  const H = 240;
  const pad = { l: 48, r: 8, t: 12, b: 24 };
  const max = Math.max(1, ...daily.flatMap((x) => [x.redeemAmount, x.spendAmount]));
  const step = (W - pad.l - pad.r) / daily.length;
  const bw = Math.max(2, Math.min(14, step / 2 - 2));
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const labelEvery = Math.ceil(daily.length / 10);
  const h = hover === null ? null : daily[hover];
  return (
    <div className="chart">
      <div className="legend">
        <span>
          <i style={{ background: 'var(--series-1)' }} />
          兑换
        </span>
        <span>
          <i style={{ background: 'var(--series-2)' }} />
          消耗
        </span>
        {h && (
          <span className="tip">
            {h.date}：兑换 ☀{fmt(h.redeemAmount)}（{h.redeemCount} 次），消耗 ☀{fmt(h.spendAmount)}
            （{h.spendCount} 次）
          </span>
        )}
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="每日兑换量与消耗量柱状图"
        onMouseLeave={() => setHover(null)}
      >
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={pad.l} x2={W - pad.r} y1={y(max * f)} y2={y(max * f)} className="grid" />
            <text x={pad.l - 6} y={y(max * f) + 4} textAnchor="end" className="axis">
              {short(Math.round(max * f))}
            </text>
          </g>
        ))}
        {daily.map((x, i) => {
          const cx = pad.l + step * (i + 0.5);
          return (
            <g key={x.date} onMouseEnter={() => setHover(i)}>
              <rect
                x={pad.l + step * i}
                y={pad.t}
                width={step}
                height={H - pad.t - pad.b}
                fill={hover === i ? 'var(--hover)' : 'transparent'}
              />
              <Bar
                x={cx - bw - 1}
                w={bw}
                top={y(x.redeemAmount)}
                base={y(0)}
                fill="var(--series-1)"
              />
              <Bar x={cx + 1} w={bw} top={y(x.spendAmount)} base={y(0)} fill="var(--series-2)" />
              {i % labelEvery === 0 && (
                <text x={cx} y={H - 6} textAnchor="middle" className="axis">
                  {x.date.slice(5)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** 顶端圆角、底端贴基线的柱子 */
function Bar({
  x,
  w,
  top,
  base,
  fill,
}: {
  x: number;
  w: number;
  top: number;
  base: number;
  fill: string;
}) {
  const hgt = base - top;
  if (hgt <= 0) return null;
  const r = Math.min(4, w / 2, hgt);
  return (
    <path
      d={`M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + w - r} Q${x + w},${top} ${x + w},${top + r} V${base} Z`}
      fill={fill}
    />
  );
}

function Bars({ rows }: { rows: { name: string; value: number; n: number }[] }) {
  if (rows.length === 0) return <p className="muted">这段时间没有消耗。</p>;
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <div className="hbars">
      {rows.slice(0, 12).map((r) => (
        <div key={r.name} className="hbar" title={`${r.name}：☀${fmt(r.value)}，${fmt(r.n)} 次`}>
          <span className="name">{r.name}</span>
          <span className="track">
            <i style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          <span className="val">
            ☀{fmt(r.value)} <span className="muted">· {fmt(r.n)} 次</span>
          </span>
        </div>
      ))}
    </div>
  );
}
