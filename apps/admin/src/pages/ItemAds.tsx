import { useEffect, useState } from 'react';
import { api, fmt } from '../api';
import { Status, useLoad, type PageProps } from './common';

// 看广告换道具：游戏每局先送几个道具，用完后每种可以花阳光买 sunPerRun 次，再要就看一条任务大厅的视频拿一个；跳关只能看视频。
// 存在 sun-api 的 app_settings 表（key = itemAds），保存后新开的游戏页生效。约定见 docs/contracts/item-ads.md。

interface ItemAds {
  enabled: boolean;
  games: string[];
  sunPerRun: number;
  perRun: number;
  perDay: number;
  maxSec: number;
  fallbackFree: number;
}

interface StatRow {
  dayStart: number;
  gameId: string;
  item: string;
  watched: number;
  fallback: number;
  users: number;
}

/** 已经改好的游戏：每局有赠送道具、第 11 关起难度配套调过 */
export const READY_GAMES: { id: string; name: string; note: string }[] = [
  { id: 'jod', name: 'Laddu Jod', note: '每局送 1 次加步数' },
  { id: 'qila', name: 'Qila Guard', note: '每局送 1 个补给箱' },
  { id: 'jet', name: 'Jugaad Jet', note: '每局送 1 个补给箱' },
];

const ITEM_NAME: Record<string, string> = {
  revive: '复活',
  skip_level: '跳关',
  extra_moves: '加步数 / 补给箱',
  hint: '提示',
  reroll: '重摇 / 换一批',
  shield: '开局护盾',
  unlock: '看广告解锁（喷气飞机 Garuda）',
};

const day = (ms: number) =>
  new Date(ms).toLocaleDateString('zh-CN', {
    timeZone: 'Asia/Kolkata',
    month: '2-digit',
    day: '2-digit',
  });

/** 把「其他游戏」输入框里的字拆成游戏 id（逗号、空格都行） */
export const parseIds = (s: string) => [
  ...new Set(
    s
      .split(/[\s,，]+/)
      .map((x) => x.trim().toLowerCase())
      .filter((x) => /^[a-z0-9_-]{1,40}$/.test(x)),
  ),
];

export function ItemAdSettings({ conn }: PageProps) {
  const load = useLoad<{
    itemAds?: ItemAds;
    tasks?: { videos: { enabled: boolean; url: string }[] };
  }>(conn, '/admin/settings');
  const stats = useLoad<{ rows: StatRow[] }>(conn, '/admin/item-ads/stats?days=7');
  const [s, setS] = useState<ItemAds | null>(null);
  const [others, setOthers] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const v = load.data?.itemAds;
    if (!v) return;
    setS(v);
    setOthers(v.games.filter((g) => !READY_GAMES.some((r) => r.id === g)).join(', '));
  }, [load.data]);

  const videos = load.data?.tasks?.videos.filter((v) => v.enabled && v.url).length ?? 0;
  const ready = (id: string) => !!s?.games.includes(id);
  const toggle = (id: string, on: boolean) =>
    s && setS({ ...s, games: on ? [...s.games, id] : s.games.filter((g) => g !== id) });
  const num = (
    k: 'sunPerRun' | 'perRun' | 'perDay' | 'maxSec' | 'fallbackFree',
    label: string,
    hint: string,
  ) =>
    s && (
      <label>
        {label}
        <input
          inputMode="numeric"
          value={String(s[k])}
          onChange={(e) => setS({ ...s, [k]: Number(e.target.value.replace(/\D/g, '')) || 0 })}
        />
        <span className="muted small">{hint}</span>
      </label>
    );

  const save = async () => {
    if (!s) return;
    setBusy(true);
    setMsg(null);
    try {
      const games = [
        ...READY_GAMES.map((r) => r.id).filter((id) => s.games.includes(id)),
        ...parseIds(others).filter((id) => !READY_GAMES.some((r) => r.id === id)),
      ];
      const saved = await api<ItemAds>(conn, 'PUT', '/admin/settings/itemAds', { ...s, games });
      setS(saved);
      setMsg({ ok: true, text: '已保存，玩家重新打开游戏后生效' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Status {...load} />
      {load.data && !load.data.itemAds && (
        <p className="muted">服务端还是旧版本，没有这个功能。等服务端发布后再来。</p>
      )}
      {s && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <section className="card">
            <h2>看广告换道具</h2>
            <p className="muted small">
              开了的游戏：每局先送几个道具，送的用完后每种道具可以花阳光买一次（次数下面可改），再要就得看一条视频。
              跳关只能看视频，而且前一关至少要有一颗星（开局费不变）。
              视频用「任务大厅」里启用的那些
              {videos > 0
                ? `，现在启用 ${videos} 条。`
                : '。现在没有启用的视频，所以即使打开总开关也不会生效。'}
              好友对战里不出现广告。
            </p>
            <div className="row">
              <label className="check">
                <input
                  type="checkbox"
                  checked={s.enabled}
                  onChange={(e) => setS({ ...s, enabled: e.target.checked })}
                />{' '}
                开启（总开关）
              </label>
            </div>
            <h3>哪些游戏开</h3>
            <div className="row">
              {READY_GAMES.map((g) => (
                <label className="check" key={g.id}>
                  <input
                    type="checkbox"
                    checked={ready(g.id)}
                    onChange={(e) => toggle(g.id, e.target.checked)}
                  />{' '}
                  {g.name}
                  <span className="muted small">（{g.note}）</span>
                </label>
              ))}
            </div>
            <label>
              其他游戏（填游戏 id，逗号隔开）
              <input
                value={others}
                onChange={(e) => setOthers(e.target.value)}
                placeholder="例如 match3, kancha"
              />
              <span className="muted small">
                这些游戏没有每局赠送的道具，第一次就要花阳光或看视频，难度也没配套调过。
              </span>
            </label>
            <h3>次数和时长</h3>
            <div className="tiles">
              {num('sunPerRun', '每局每种道具能花阳光买几次', '0–20；0 = 只能看视频，跳关不受影响')}
              {num('perRun', '每局最多看几次', '1–20，复活也算，跳关不算')}
              {num('perDay', '每人每天最多看几次', '1–1000，按印度时间 0 点重置')}
              {num('maxSec', '每条最多看多少秒', '5–120；视频比这短就看完整条')}
              {num('fallbackFree', '视频放不出来时每局白送几个', '0–5；0 = 放不出来就拿不到道具')}
            </div>
            <div className="row">
              <button disabled={busy}>{busy ? '保存中…' : '保存'}</button>
              {msg && <span className={msg.ok ? 'ok' : 'error'}>{msg.text}</span>}
            </div>
          </section>
        </form>
      )}
      <section className="card">
        <h2>最近 7 天</h2>
        <Status {...stats} />
        {stats.data &&
          (stats.data.rows.length ? (
            <table>
              <thead>
                <tr>
                  <th>日期（印度）</th>
                  <th>游戏</th>
                  <th>道具</th>
                  <th>看完视频</th>
                  <th>放不出来白送</th>
                  <th>人数</th>
                </tr>
              </thead>
              <tbody>
                {stats.data.rows.map((r) => (
                  <tr key={`${r.dayStart}-${r.gameId}-${r.item}`}>
                    <td>{day(r.dayStart)}</td>
                    <td>{READY_GAMES.find((g) => g.id === r.gameId)?.name ?? r.gameId}</td>
                    <td>{ITEM_NAME[r.item] ?? r.item}</td>
                    <td>{fmt(r.watched)}</td>
                    <td>{fmt(r.fallback)}</td>
                    <td>{fmt(r.users)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted">还没有人看过。</p>
          ))}
      </section>
    </>
  );
}
