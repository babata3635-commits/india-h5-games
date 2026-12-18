import { useMemo, useState } from 'react';
import { api, ITEM_NAMES, ITEMS } from '../api';
import { Status, useLoad, type PageProps } from './common';

interface Row {
  gameId: string;
  item: string;
  level?: number;
  price: number;
}
interface Draft {
  item: string;
  level: string;
  price: string;
}

export function Prices({ conn }: PageProps) {
  const all = useLoad<{ items: Row[] }>(conn, '/admin/prices');
  const games = useMemo(
    () => [...new Set(['*', ...(all.data?.items.map((r) => r.gameId) ?? [])])],
    [all.data],
  );
  const [gameId, setGameId] = useState('*');
  const [newGame, setNewGame] = useState('');
  const [draft, setDraft] = useState<Draft[] | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const current: Draft[] =
    draft ??
    (all.data?.items ?? [])
      .filter((r) => r.gameId === gameId)
      .map((r) => ({
        item: r.item,
        level: r.level ? String(r.level) : '',
        price: String(r.price),
      }));
  const edit = (i: number, patch: Partial<Draft>) =>
    setDraft(current.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const pick = (g: string) => {
    setGameId(g);
    setDraft(null);
    setMsg('');
    setErr('');
  };

  return (
    <section className="card">
      <h2>价格</h2>
      <p className="muted">
        「全局默认」对所有游戏生效；某个游戏有自己的价格时以它为准。关卡留空表示该道具的默认价格。保存后立即生效，游戏和大厅都不用改。
      </p>
      <Status {...all} />
      <div className="row">
        {games.map((g) => (
          <button key={g} className={g === gameId ? 'tab on' : 'tab'} onClick={() => pick(g)}>
            {g === '*' ? '全局默认' : g}
          </button>
        ))}
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            pick(newGame.trim());
            setDraft([]);
            setNewGame('');
          }}
        >
          <input
            value={newGame}
            onChange={(e) => setNewGame(e.target.value)}
            placeholder="游戏 id，例如 tiffin-dash"
            pattern="[a-z0-9][a-z0-9\-]{0,39}"
            required
          />
          <button>为这个游戏单独定价</button>
        </form>
      </div>
      <table>
        <thead>
          <tr>
            <th>道具</th>
            <th>关卡</th>
            <th>价格（Sun）</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {current.map((r, i) => (
            <tr key={i}>
              <td>
                <select value={r.item} onChange={(e) => edit(i, { item: e.target.value })}>
                  {ITEMS.map((it) => (
                    <option key={it} value={it}>
                      {ITEM_NAMES[it]}（{it}）
                    </option>
                  ))}
                </select>
              </td>
              <td>
                <input
                  type="number"
                  min={1}
                  placeholder="默认"
                  value={r.level}
                  onChange={(e) => edit(i, { level: e.target.value })}
                />
              </td>
              <td>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={r.price}
                  onChange={(e) => edit(i, { price: e.target.value })}
                />
              </td>
              <td>
                <button
                  className="danger"
                  onClick={() => setDraft(current.filter((_, j) => j !== i))}
                >
                  删除
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row">
        <button
          onClick={() => setDraft([...current, { item: 'revive', level: '', price: '5000' }])}
        >
          加一行
        </button>
        <button
          className="primary"
          disabled={!draft}
          onClick={async () => {
            setErr('');
            setMsg('');
            try {
              await api(conn, 'PUT', '/admin/prices', {
                gameId,
                items: current.map((r) => ({
                  item: r.item,
                  price: Number(r.price),
                  ...(r.level ? { level: Number(r.level) } : {}),
                })),
              });
              setDraft(null);
              await all.reload();
              setMsg('已保存');
            } catch (e) {
              setErr((e as Error).message);
            }
          }}
        >
          保存
        </button>
        {draft && <button onClick={() => setDraft(null)}>放弃修改</button>}
        {msg && <span className="ok">{msg}</span>}
      </div>
      {err && <p className="error">{err}</p>}
      {gameId === '*' && current.length < ITEMS.length && (
        <p className="error">注意：全局默认里没有价格的道具，在没有单独定价的游戏里会买不了。</p>
      )}
    </section>
  );
}
