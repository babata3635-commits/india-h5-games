import { useState } from 'react';
import { api, fmt, fmtTime, ITEM_NAMES } from '../api';
import { Status, useLoad, type PageProps } from './common';

interface Entry {
  id: number;
  userId: string;
  type: string;
  amount: number;
  balanceAfter: number;
  ref: string;
  gameId: string | null;
  item: string | null;
  note: string | null;
  createdAt: number;
}
interface User {
  userId: string;
  balance: number;
  stars: number;
  status: 'active' | 'banned';
  createdAt: number;
  lastSeenAt: number;
}
const TYPE: Record<string, string> = {
  redeem: '兑换 Key',
  spend: '游戏消耗',
  adjust: '人工调账',
  bonus: '欢迎奖励',
  purchase: '充值',
  bet: '竞猜押注',
  win: '竞猜派奖',
  transfer_out: '转给好友',
  transfer_in: '好友转入',
};

export function Ledger({ conn }: PageProps) {
  const [input, setInput] = useState('');
  const [userId, setUserId] = useState('');
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors[cursors.length - 1];
  const q = `?limit=50${userId ? `&userId=${encodeURIComponent(userId)}` : ''}${cursor ? `&cursor=${cursor}` : ''}`;
  const ledger = useLoad<{ items: Entry[]; nextCursor: string | null }>(conn, `/admin/ledger${q}`);
  const user = useLoad<User>(conn, userId ? `/admin/users/${encodeURIComponent(userId)}` : null);
  const [amount, setAmount] = useState(0);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');

  const act = async (fn: () => Promise<unknown>) => {
    setErr('');
    try {
      await fn();
      void user.reload();
      void ledger.reload();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <>
      <section className="card">
        <h2>查用户</h2>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            setCursors([]);
            setUserId(input.trim());
          }}
        >
          <label className="grow">
            用户 ID（留空看全部流水）
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="u_…" />
          </label>
          <button>查询</button>
        </form>
        {userId && <Status {...user} />}
        {userId && user.data && (
          <>
            <div className="tiles">
              <div className="tile">
                <span>余额</span>
                <b>☀{fmt(user.data.balance)}</b>
              </div>
              <div className="tile">
                <span>Stars</span>
                <b>{fmt(user.data.stars)}</b>
              </div>
              <div className="tile">
                <span>状态</span>
                <b>{user.data.status === 'active' ? '正常' : '已封禁'}</b>
              </div>
              <div className="tile">
                <span>注册 / 最近登录</span>
                <b className="small">
                  {fmtTime(user.data.createdAt)}
                  <br />
                  {fmtTime(user.data.lastSeenAt)}
                </b>
              </div>
            </div>
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                if (!confirm(`给该用户${amount > 0 ? '增加' : '扣除'} ☀${fmt(Math.abs(amount))}？`))
                  return;
                void act(() =>
                  api(conn, 'POST', `/admin/users/${userId}/adjust`, {
                    amount,
                    reason: reason.trim(),
                  }),
                );
              }}
            >
              <label>
                调账金额（负数为扣除）
                <input
                  type="number"
                  step={1}
                  value={amount}
                  onChange={(e) => setAmount(+e.target.value)}
                />
              </label>
              <label className="grow">
                原因（会写进流水）
                <input
                  value={reason}
                  maxLength={200}
                  required
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <button disabled={!amount}>调账</button>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  const next = user.data!.status === 'active' ? 'banned' : 'active';
                  if (
                    !confirm(
                      next === 'banned'
                        ? '永久拉黑该用户？拉黑后不能兑换和消耗。要限期禁用或填写原因，请到「用户管理」。'
                        : '解除封禁？',
                    )
                  )
                    return;
                  void act(() =>
                    api(conn, 'POST', `/admin/users/${userId}/status`, { status: next }),
                  );
                }}
              >
                {user.data.status === 'active' ? '封禁' : '解除封禁'}
              </button>
            </form>
            {err && <p className="error">{err}</p>}
          </>
        )}
      </section>

      <section className="card">
        <h2>{userId ? '该用户的流水' : '全部流水'}</h2>
        <Status {...ledger} />
        <table>
          <thead>
            <tr>
              <th>时间</th>
              {!userId && <th>用户</th>}
              <th>类型</th>
              <th className="num">金额</th>
              <th className="num">之后余额</th>
              <th>说明</th>
            </tr>
          </thead>
          <tbody>
            {ledger.data?.items.map((x) => (
              <tr key={x.id}>
                <td>{fmtTime(x.createdAt)}</td>
                {!userId && (
                  <td>
                    <button
                      className="link"
                      onClick={() => {
                        setInput(x.userId);
                        setCursors([]);
                        setUserId(x.userId);
                      }}
                    >
                      {x.userId.slice(0, 12)}…
                    </button>
                  </td>
                )}
                <td>{TYPE[x.type] ?? x.type}</td>
                <td className="num">
                  {x.amount > 0 ? '+' : '−'}☀{fmt(Math.abs(x.amount))}
                </td>
                <td className="num">☀{fmt(x.balanceAfter)}</td>
                <td>
                  {x.type === 'spend'
                    ? `${x.gameId} · ${ITEM_NAMES[x.item ?? ''] ?? x.item}`
                    : (x.note ?? '')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {ledger.data?.items.length === 0 && <p className="muted">没有流水。</p>}
        <div className="row">
          <button disabled={cursors.length === 0} onClick={() => setCursors(cursors.slice(0, -1))}>
            上一页
          </button>
          <button
            disabled={!ledger.data?.nextCursor}
            onClick={() => setCursors([...cursors, ledger.data!.nextCursor!])}
          >
            下一页
          </button>
        </div>
      </section>
    </>
  );
}
