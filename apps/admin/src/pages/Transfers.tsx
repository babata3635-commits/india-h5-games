import { useEffect, useState } from 'react';
import { api, fmt, fmtTime } from '../api';
import { Status, useLoad, type PageProps } from './common';

interface Settings {
  enabled: number;
  minAmount: number;
  maxAmount: number;
  dailySendCap: number;
  dailySendCount: number;
  dailyReceiveCap: number;
  friendMinHours: number;
  accountMinHours: number;
  senderMinHours: number;
  senderMinPlays: number;
  maxFriends: number;
  requestsPerDay: number;
  paidSunTransferable: number;
}
interface Row {
  id: string;
  fromUser: string;
  fromCode: string | null;
  toUser: string;
  toCode: string | null;
  amount: number;
  createdAt: number;
}
interface TopRow {
  userId: string;
  n: number;
  total: number;
  peers: number;
}

const FIELDS: { key: keyof Settings; label: string; hint: string }[] = [
  { key: 'minAmount', label: '单笔最少', hint: 'Sun' },
  { key: 'maxAmount', label: '单笔最多', hint: 'Sun' },
  { key: 'dailySendCap', label: '每人每天最多转出', hint: 'Sun，0 = 不限' },
  { key: 'dailySendCount', label: '每人每天最多转几笔', hint: '0 = 不限' },
  { key: 'dailyReceiveCap', label: '每人每天最多收到', hint: 'Sun，0 = 不限' },
  { key: 'friendMinHours', label: '成为好友多久后才能转', hint: '小时' },
  { key: 'accountMinHours', label: '账号注册多久后才能转/收', hint: '小时' },
  { key: 'senderMinHours', label: '转出方账号注册多久后才能转出', hint: '小时，0 = 不限' },
  { key: 'senderMinPlays', label: '转出方至少玩完多少局才能转出', hint: '0 = 不限' },
  { key: 'maxFriends', label: '每人最多好友数', hint: '' },
  { key: 'requestsPerDay', label: '每人每天最多发好友申请', hint: '' },
];

export function Transfers({ conn }: PageProps) {
  const settings = useLoad<{ settings: Settings }>(conn, '/admin/transfer-settings');
  const [form, setForm] = useState<Settings | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (settings.data) setForm(settings.data.settings);
  }, [settings.data]);

  const save = async (patch: Partial<Settings>) => {
    setErr('');
    setMsg('');
    try {
      const r = await api<{ settings: Settings }>(conn, 'PUT', '/admin/transfer-settings', patch);
      setForm(r.settings);
      setMsg('已保存，立即生效');
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const [input, setInput] = useState('');
  const [filter, setFilter] = useState('');
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors[cursors.length - 1];
  const f = filter.startsWith('u_')
    ? `&userId=${encodeURIComponent(filter)}`
    : filter
      ? `&code=${encodeURIComponent(filter)}`
      : '';
  const list = useLoad<{ items: Row[]; nextCursor: string | null }>(
    conn,
    `/admin/transfers?limit=50${f}${cursor ? `&cursor=${cursor}` : ''}`,
  );
  const top = useLoad<{
    today: { n: number; total: number };
    topSenders: TopRow[];
    topReceivers: TopRow[];
  }>(conn, '/admin/transfers/top');

  const who = (id: string, code: string | null) => (
    <button
      className="link"
      title={id}
      onClick={() => {
        setInput(id);
        setCursors([]);
        setFilter(id);
      }}
    >
      {code ?? id.slice(0, 12)}
    </button>
  );

  return (
    <>
      <section className="card">
        <h2>好友互转设置</h2>
        <Status {...settings} />
        {form && (
          <>
            <div className="row">
              <b>互转：{form.enabled === 1 ? '开启中' : '已关闭'}</b>
              <button
                className={form.enabled === 1 ? 'danger' : 'primary'}
                onClick={() => save({ enabled: form.enabled === 1 ? 0 : 1 })}
              >
                {form.enabled === 1 ? '一键关闭互转' : '开启互转'}
              </button>
              <span className="muted small">关闭后玩家还能加好友，但不能转 Sun。</span>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const { enabled: _e, ...rest } = form;
                void save(rest);
              }}
            >
              <div className="tiles">
                {FIELDS.map((x) => (
                  <label key={x.key}>
                    {x.label}
                    <input
                      type="number"
                      min={0}
                      value={form[x.key]}
                      onChange={(e) => setForm({ ...form, [x.key]: Number(e.target.value) })}
                    />
                    <span className="muted small">{x.hint}</span>
                  </label>
                ))}
                <label>
                  充值买的 Sun 能否转
                  <select
                    value={form.paidSunTransferable}
                    onChange={(e) =>
                      setForm({ ...form, paidSunTransferable: Number(e.target.value) })
                    }
                  >
                    <option value={0}>不能（推荐，防倒卖）</option>
                    <option value={1}>能</option>
                  </select>
                </label>
              </div>
              <div className="row">
                <button className="primary">保存限额</button>
                {msg && <span className="ok">{msg}</span>}
              </div>
            </form>
            {err && <p className="error">{err}</p>}
          </>
        )}
      </section>

      <section className="card">
        <h2>今天（印度时间）</h2>
        <Status {...top} />
        {top.data && (
          <>
            <p>
              共 {fmt(top.data.today.n)} 笔，☀{fmt(top.data.today.total)}
            </p>
            <div className="row" style={{ alignItems: 'flex-start' }}>
              {(['topSenders', 'topReceivers'] as const).map((k) => (
                <table key={k} className="grow">
                  <thead>
                    <tr>
                      <th>{k === 'topSenders' ? '转出最多' : '收到最多'}</th>
                      <th className="num">笔数</th>
                      <th className="num">人数</th>
                      <th className="num">金额</th>
                    </tr>
                  </thead>
                  <tbody>
                    {top.data![k].map((r) => (
                      <tr key={r.userId}>
                        <td>{who(r.userId, null)}</td>
                        <td className="num">{r.n}</td>
                        <td className="num">{r.peers}</td>
                        <td className="num">☀{fmt(r.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}
            </div>
            <p className="muted small">
              一个人收到很多人的转账（人数多），常见于集中收号或倒卖，可以到「用户与流水」查看后封号。
            </p>
          </>
        )}
      </section>

      <section className="card">
        <h2>转账记录</h2>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            setCursors([]);
            setFilter(input.trim());
          }}
        >
          <label className="grow">
            用户 ID 或好友码（留空看全部）
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="u_… 或玩家 ID 1234 5678"
            />
          </label>
          <button>查询</button>
        </form>
        <Status {...list} />
        <table>
          <thead>
            <tr>
              <th>时间</th>
              <th>转出</th>
              <th>收款</th>
              <th className="num">金额</th>
            </tr>
          </thead>
          <tbody>
            {list.data?.items.map((r) => (
              <tr key={r.id}>
                <td>{fmtTime(r.createdAt)}</td>
                <td>{who(r.fromUser, r.fromCode)}</td>
                <td>{who(r.toUser, r.toCode)}</td>
                <td className="num">☀{fmt(r.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.data?.items.length === 0 && <p className="muted">没有转账。</p>}
        <div className="row">
          <button disabled={cursors.length === 0} onClick={() => setCursors(cursors.slice(0, -1))}>
            上一页
          </button>
          <button
            disabled={!list.data?.nextCursor}
            onClick={() => setCursors([...cursors, list.data!.nextCursor!])}
          >
            下一页
          </button>
        </div>
      </section>
    </>
  );
}
