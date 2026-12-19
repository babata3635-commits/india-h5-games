import { useEffect, useState } from 'react';
import { api, fmt, fmtTime } from '../api';
import { Status, useLoad, type PageProps } from './common';

type Period = 'day' | 'week';
interface Reward {
  id: string;
  period: Period;
  periodStart: number;
  rank: number;
  userId: string;
  nickname: string | null;
  spent: number;
  amount: number;
  hint: string;
  expiresAt: number;
  createdAt: number;
  redeemedAt: number | null;
}
interface Settlement {
  period: Period;
  periodStart: number;
  periodEnd: number;
  winners: number;
  total: number;
  settledAt: number;
}
type Table = Record<Period, number[]>;

const NAME: Record<Period, string> = { day: '日榜', week: '周榜' };
/** 印度时间的日期（周期起点） */
const istDate = (ms: number) => new Date(ms + 5.5 * 3600_000).toISOString().slice(0, 10);

export function Leaderboard({ conn }: PageProps) {
  const load = useLoad<{ rewards: Reward[]; settlements: Settlement[]; table: Table }>(
    conn,
    '/admin/leaderboard/rewards?limit=300',
  );
  const [form, setForm] = useState<Record<Period, string>>({ day: '', week: '' });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (load.data)
      setForm({ day: load.data.table.day.join(', '), week: load.data.table.week.join(', ') });
  }, [load.data]);

  const run = async (fn: () => Promise<string>) => {
    setErr('');
    setMsg('');
    try {
      setMsg(await fn());
      await load.reload();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const parse = (s: string) =>
    s
      .split(/[,，\s]+/)
      .filter(Boolean)
      .map((x) => Number(x.replace(/_/g, '')));

  return (
    <>
      <section className="card">
        <h2>排行榜奖励额度</h2>
        <p className="muted small">
          按名次填，逗号分隔，最多 8 个（第 1 名在前）。日榜印度时间每天 0 点结算，周榜周一 0
          点结算；获奖者拿到只能本人兑换的 Key，30 天有效，不享受 VIP
          兑换加赠。改动从下一次结算生效。
        </p>
        <Status {...load} />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await api(conn, 'PUT', '/admin/leaderboard/rewards', {
                day: parse(form.day),
                week: parse(form.week),
              });
              return '已保存';
            });
          }}
        >
          <div className="tiles">
            {(['day', 'week'] as const).map((p) => (
              <label key={p}>
                {NAME[p]}（Sun）
                <input
                  value={form[p]}
                  onChange={(e) => setForm({ ...form, [p]: e.target.value })}
                />
                <span className="muted small">
                  合计 ☀{fmt(parse(form[p]).reduce((a, b) => a + (b || 0), 0))} / 期
                </span>
              </label>
            ))}
          </div>
          <div className="row">
            <button className="primary">保存额度</button>
            <button
              type="button"
              onClick={() =>
                run(async () => {
                  const r = await api<{
                    results: { period: Period; settled: boolean; winners: number }[];
                  }>(conn, 'POST', '/admin/leaderboard/settle');
                  return r.results
                    .map(
                      (x) =>
                        `${NAME[x.period]}：${x.settled ? `已发给 ${x.winners} 人` : '上一期已结算过'}`,
                    )
                    .join('；');
                })
              }
            >
              手动补结算上一期
            </button>
            {msg && <span className="ok">{msg}</span>}
          </div>
        </form>
        {err && <p className="error">{err}</p>}
      </section>

      <section className="card">
        <h2>结算记录</h2>
        {load.data && (
          <table>
            <thead>
              <tr>
                <th>榜单</th>
                <th>周期（印度时间）</th>
                <th className="num">获奖人数</th>
                <th className="num">发出总额</th>
                <th>结算时间</th>
              </tr>
            </thead>
            <tbody>
              {load.data.settlements.map((s) => (
                <tr key={`${s.period}-${s.periodStart}`}>
                  <td>{NAME[s.period]}</td>
                  <td>
                    {istDate(s.periodStart)}
                    {s.period === 'week' ? ` ~ ${istDate(s.periodEnd - 1)}` : ''}
                  </td>
                  <td className="num">{s.winners}</td>
                  <td className="num">☀{fmt(s.total)}</td>
                  <td>{fmtTime(s.settledAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card">
        <h2>发奖记录</h2>
        {load.data && (
          <table>
            <thead>
              <tr>
                <th>榜单</th>
                <th>周期</th>
                <th className="num">名次</th>
                <th>用户</th>
                <th className="num">期内消耗</th>
                <th className="num">奖励</th>
                <th>Key</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              {load.data.rewards.map((r) => (
                <tr key={r.id}>
                  <td>{NAME[r.period]}</td>
                  <td>{istDate(r.periodStart)}</td>
                  <td className="num">#{r.rank}</td>
                  <td title={r.userId}>{r.nickname ?? r.userId.slice(0, 12)}</td>
                  <td className="num">☀{fmt(r.spent)}</td>
                  <td className="num">☀{fmt(r.amount)}</td>
                  <td className="muted">…{r.hint}</td>
                  <td>
                    {r.redeemedAt
                      ? `已领取 ${fmtTime(r.redeemedAt)}`
                      : r.expiresAt <= Date.now()
                        ? '已过期'
                        : `未领取（${fmtTime(r.expiresAt)} 前有效）`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
