import { useEffect, useState } from 'react';
import { api } from '../api';
import { Status, useLoad, type PageProps } from './common';

// 游戏记录榜（改版第 5 批，取代阳光消耗榜）：哪些游戏有榜、各按什么排、显示前几名；消耗榜什么时候停。
// 存在 sun-api 的 app_settings 表（key = records），保存后 1 分钟内生效。约定见 docs/contracts/records.md。

interface RecordGame {
  id: string;
  by: 'level' | 'score' | 'time';
}
interface Records {
  games: RecordGame[];
  topN: number;
  spendStopAt: number;
}

const IST = 5.5 * 3600_000;
const DAY = 86_400_000;
/** 印度时间今天结束（明天 0 点） */
const endOfTodayIst = () => (Math.floor((Date.now() + IST) / DAY) + 1) * DAY - IST;
const istText = (ms: number) =>
  new Date(ms).toLocaleString('zh-CN', { timeZone: 'Asia/Kolkata', hour12: false }) +
  '（印度时间）';

export function RecordsSettings({ conn }: PageProps) {
  const load = useLoad<{ records: Records }>(conn, '/admin/settings');
  const [rec, setRec] = useState<Records | null>(null);
  const [newId, setNewId] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (load.data) setRec(load.data.records);
  }, [load.data]);

  const save = async (patch: Partial<Records> = {}) => {
    if (!rec) return;
    setMsg(null);
    try {
      const saved = await api<Records>(conn, 'PUT', '/admin/settings/records', {
        ...rec,
        ...patch,
      });
      setRec(saved);
      setMsg({ ok: true, text: '已保存，1 分钟内生效' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };

  const move = (i: number, d: number) => {
    if (!rec) return;
    const g = [...rec.games];
    const j = i + d;
    if (j < 0 || j >= g.length) return;
    [g[i], g[j]] = [g[j]!, g[i]!];
    setRec({ ...rec, games: g });
  };

  const stopped = rec && rec.spendStopAt > 0 && Date.now() >= rec.spendStopAt;

  return (
    <>
      <Status {...load} />
      {rec && (
        <>
          <section className="card">
            <h2>记录榜游戏</h2>
            <p className="muted small">
              每款游戏一个榜，只排注册账号，只做荣誉不发奖。「最高关」适合闯关、段位类；「最高分」适合单局分数能比的（板球、方块、射击）；「最快用时」只有克朗棋和赛车能选。
              顺序就是首页切换游戏的顺序。游戏 id 和游戏里 SunSDK 用的一样（例如 jet、carrom）。
            </p>
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>游戏 id</th>
                  <th>按什么排</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rec.games.map((g, i) => (
                  <tr key={g.id}>
                    <td>{i + 1}</td>
                    <td>
                      <code>{g.id}</code>
                    </td>
                    <td>
                      <select
                        value={g.by}
                        onChange={(e) =>
                          setRec({
                            ...rec,
                            games: rec.games.map((x) =>
                              x.id === g.id ? { ...x, by: e.target.value as RecordGame['by'] } : x,
                            ),
                          })
                        }
                      >
                        <option value="level">最高关</option>
                        <option value="score">最高分</option>
                        {/* 只有会上报用时的游戏能选（sun-api settings.ts 的 TIME_GAMES） */}
                        {g.id === 'carrom' && <option value="time">最快用时（困难档）</option>}
                        {g.id === 'sadak' && <option value="time">最快用时（第 1 关）</option>}
                      </select>
                    </td>
                    <td className="row">
                      <button type="button" onClick={() => move(i, -1)} disabled={i === 0}>
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => move(i, 1)}
                        disabled={i === rec.games.length - 1}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setRec({ ...rec, games: rec.games.filter((x) => x.id !== g.id) })
                        }
                      >
                        移除
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="row">
              <input
                placeholder="加一款：游戏 id"
                value={newId}
                onChange={(e) => setNewId(e.target.value.trim().toLowerCase())}
              />
              <button
                type="button"
                disabled={!newId || rec.games.some((g) => g.id === newId)}
                onClick={() => {
                  setRec({ ...rec, games: [...rec.games, { id: newId, by: 'level' }] });
                  setNewId('');
                }}
              >
                添加
              </button>
            </div>
            <label>
              每个榜显示前几名
              <input
                inputMode="numeric"
                value={rec.topN}
                onChange={(e) => setRec({ ...rec, topN: Number(e.target.value) || 0 })}
              />
              <span className="muted small">3–50</span>
            </label>
            <div className="row">
              <button type="button" onClick={() => void save()}>
                保存
              </button>
              {msg && <span className={msg.ok ? 'ok' : 'error'}>{msg.text}</span>}
            </div>
          </section>

          <section className="card">
            <h2>阳光消耗榜（已改成记录榜）</h2>
            <p className="muted small">
              消耗榜已取消，过了停止时间就不再结算、不再发奖。奖励额度和发奖记录还在「排行榜奖励」页。
            </p>
            <p>
              {rec.spendStopAt > 0
                ? `${stopped ? '已停止' : '将在'}：${istText(rec.spendStopAt)}${stopped ? '' : ' 停止'}`
                : '还没停（照常每天结算）'}
            </p>
            <div className="row">
              {!stopped && (
                <button type="button" onClick={() => void save({ spendStopAt: endOfTodayIst() })}>
                  今天结束时停止
                </button>
              )}
              {rec.spendStopAt > 0 && !stopped && (
                <button type="button" onClick={() => void save({ spendStopAt: 0 })}>
                  取消停止
                </button>
              )}
            </div>
          </section>
        </>
      )}
    </>
  );
}
