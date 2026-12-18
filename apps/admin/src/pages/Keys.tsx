import { useState } from 'react';
import { api, download, fmt, fmtTime, toCsv } from '../api';
import { Status, useLoad, type PageProps } from './common';

interface Batch {
  batchId: string;
  kind: 'generated' | 'legacy';
  amount: number | null;
  count: number;
  source: string;
  note: string | null;
  expiresAt: number | null;
  revokedAt: number | null;
  createdAt: number;
  redeemed: number;
  redeemedAmount: number;
}
interface Created {
  batchId: string;
  amount: number;
  source: string;
  expiresAt: number | null;
  keys: string[];
}

export function Keys({ conn }: PageProps) {
  const list = useLoad<{ items: Batch[] }>(conn, '/admin/keys/batches');
  const [count, setCount] = useState(100);
  const [amount, setAmount] = useState(100000);
  const [source, setSource] = useState('dramapx');
  const [note, setNote] = useState('');
  const [days, setDays] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [created, setCreated] = useState<Created | null>(null);
  const [lookupCode, setLookupCode] = useState('');
  const [lookup, setLookup] = useState<Record<string, unknown> | string | null>(null);

  const saveCsv = (b: Created) =>
    download(
      `sun-keys-${b.source}-${b.amount}-${b.batchId.slice(2, 10)}.csv`,
      toCsv([
        ['code', 'amount', 'batch_id', 'source', 'expires_at'],
        ...b.keys.map((k) => [
          k,
          b.amount,
          b.batchId,
          b.source,
          b.expiresAt ? new Date(b.expiresAt).toISOString() : '',
        ]),
      ]),
    );

  return (
    <>
      <section className="card">
        <h2>生成一批 Key</h2>
        <form
          className="row"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              !confirm(
                `生成 ${fmt(count)} 个面额 ☀${fmt(amount)} 的 Key，共 ☀${fmt(count * amount)}？`,
              )
            )
              return;
            setBusy(true);
            setErr('');
            try {
              const b = await api<Created>(conn, 'POST', '/admin/keys/batch', {
                count,
                amount,
                source: source.trim(),
                ...(note.trim() ? { note: note.trim() } : {}),
                ...(days > 0 ? { expiresAt: Date.now() + days * 86_400_000 } : {}),
              });
              setCreated(b);
              saveCsv(b);
              void list.reload();
            } catch (e) {
              setErr((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            数量（最多 2000）
            <input
              type="number"
              min={1}
              max={2000}
              value={count}
              onChange={(e) => setCount(+e.target.value)}
            />
          </label>
          <label>
            面额（Sun）
            <input
              type="number"
              min={1}
              step={1}
              value={amount}
              onChange={(e) => setAmount(+e.target.value)}
            />
          </label>
          <label>
            来源
            <input
              value={source}
              maxLength={60}
              required
              onChange={(e) => setSource(e.target.value)}
            />
          </label>
          <label>
            有效天数（0 = 不过期）
            <input
              type="number"
              min={0}
              max={3650}
              value={days}
              onChange={(e) => setDays(+e.target.value)}
            />
          </label>
          <label className="grow">
            备注
            <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
          </label>
          <button className="primary" disabled={busy}>
            {busy ? '生成中…' : '生成并下载 CSV'}
          </button>
        </form>
        {err && <p className="error">{err}</p>}
        {created && (
          <div className="notice">
            <p>
              <strong>已生成 {fmt(created.keys.length)} 个 Key，CSV 已下载。</strong>
              明文 Key 只在这一次出现，服务端只保存哈希，离开本页后无法再导出。
            </p>
            <button onClick={() => saveCsv(created)}>再下载一次 CSV</button>
            <textarea
              readOnly
              rows={Math.min(6, created.keys.length)}
              value={created.keys.join('\n')}
            />
          </div>
        )}
      </section>

      <section className="card">
        <h2>查一个 Key</h2>
        <form
          className="row"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              setLookup(await api(conn, 'POST', '/admin/keys/lookup', { code: lookupCode }));
            } catch (e) {
              setLookup((e as Error).message);
            }
          }}
        >
          <label className="grow">
            Key
            <input
              value={lookupCode}
              onChange={(e) => setLookupCode(e.target.value)}
              placeholder="SUN-XXXX-XXXX-XXXX-XXXX"
              required
            />
          </label>
          <button>查询</button>
        </form>
        {typeof lookup === 'string' && <p className="error">{lookup}</p>}
        {lookup && typeof lookup === 'object' && (
          <p>
            面额 ☀{fmt(Number(lookup.amount))} · 来源 {String(lookup.source)} · 批次{' '}
            <code>{String(lookup.batchId)}</code> ·{' '}
            {lookup.redeemedBy ? (
              <>
                已于 {fmtTime(Number(lookup.redeemedAt))} 被{' '}
                <code>{String(lookup.redeemedBy)}</code> 兑换
              </>
            ) : lookup.revokedAt ? (
              '已作废'
            ) : (
              '未兑换'
            )}
          </p>
        )}
      </section>

      <section className="card">
        <h2>批次</h2>
        <Status {...list} />
        <table>
          <thead>
            <tr>
              <th>创建时间</th>
              <th>来源</th>
              <th className="num">面额</th>
              <th className="num">已兑换 / 总数</th>
              <th className="num">已兑换 Sun</th>
              <th>过期</th>
              <th>状态</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.data?.items.map((b) => (
              <tr key={b.batchId}>
                <td>{fmtTime(b.createdAt)}</td>
                <td>
                  {b.source}
                  {b.kind === 'legacy' && <span className="tag">旧 Key</span>}
                  {b.note && <div className="muted small">{b.note}</div>}
                </td>
                <td className="num">{b.amount ? `☀${fmt(b.amount)}` : '—'}</td>
                <td className="num">
                  {fmt(b.redeemed)} / {fmt(b.count)}
                </td>
                <td className="num">☀{fmt(b.redeemedAmount)}</td>
                <td>{b.expiresAt ? fmtTime(b.expiresAt) : '不过期'}</td>
                <td>
                  {b.revokedAt
                    ? '已作废'
                    : b.expiresAt && b.expiresAt < Date.now()
                      ? '已过期'
                      : '有效'}
                </td>
                <td>
                  {!b.revokedAt && (
                    <button
                      className="danger"
                      onClick={async () => {
                        if (
                          !confirm(
                            `作废这批里还没兑换的 ${fmt(b.count - b.redeemed)} 个 Key？作废后不能恢复。`,
                          )
                        )
                          return;
                        await api(conn, 'POST', `/admin/keys/batches/${b.batchId}/revoke`);
                        void list.reload();
                      }}
                    >
                      作废
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.data?.items.length === 0 && <p className="muted">还没有批次。</p>}
      </section>
    </>
  );
}
