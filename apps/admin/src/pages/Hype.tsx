import { useEffect, useState } from 'react';
import { api, fmt } from '../api';
import { Status, useLoad, type PageProps } from './common';

// 人气展示：首页在线人数、游戏卡「N 人在玩」、首页动态滚动条、排行榜虚拟玩家。
// 存在 sun-api 的 app_settings 表（key = hype），大厅读 GET /v1/promo（最多缓存 1 分钟）。

interface Hype {
  enabled: boolean;
  onlineMin: number;
  onlineMax: number;
  perGame: boolean;
  ticker: boolean;
  leaderboard: boolean;
  leaderboardBots: number;
  leaderboardTopDay: number;
}

const num = (s: string) => Number(s.replace(/[,_\s]/g, '')) || 0;

export function HypeSettings({ conn }: PageProps) {
  const load = useLoad<{ hype: Hype }>(conn, '/admin/settings');
  const [hype, setHype] = useState<Hype | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (load.data) setHype(load.data.hype);
  }, [load.data]);

  const save = async (_part: 'hype', value: unknown) => {
    setMsg(null);
    try {
      setHype(await api<Hype>(conn, 'PUT', '/admin/settings/hype', value));
      setMsg({ ok: true, text: '已保存，大厅约 1 分钟内生效' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };
  const note = (_part: string) =>
    msg && <span className={msg.ok ? 'ok' : 'error'}>{msg.text}</span>;

  return (
    <>
      <Status {...load} />
      {hype && (
        <section className="card">
          <h2>人气展示</h2>
          <p className="muted small">
            让大厅看起来更热闹：首页在线人数、自研游戏卡上「N
            人在玩」、首页动态滚动条（某某通过第几关、升到 VIP 几）。数字按印度时间变化（凌晨 4
            点接近下限、晚上 9 点接近上限），不写库、不影响余额。
            竞猜游戏不显示在玩人数，动态里也不出现竞猜和 Sun 金额。
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save('hype', hype);
            }}
          >
            <div className="row">
              <label className="check">
                <input
                  type="checkbox"
                  checked={hype.enabled}
                  onChange={(e) => setHype({ ...hype, enabled: e.target.checked })}
                />{' '}
                开启首页人气（总开关）
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={hype.perGame}
                  onChange={(e) => setHype({ ...hype, perGame: e.target.checked })}
                />{' '}
                游戏卡显示「N 人在玩」
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={hype.ticker}
                  onChange={(e) => setHype({ ...hype, ticker: e.target.checked })}
                />{' '}
                首页动态滚动条
              </label>
            </div>
            <div className="tiles">
              <label>
                在线人数下限（凌晨）
                <input
                  inputMode="numeric"
                  value={fmt(hype.onlineMin)}
                  onChange={(e) => setHype({ ...hype, onlineMin: num(e.target.value) })}
                />
              </label>
              <label>
                在线人数上限（晚高峰）
                <input
                  inputMode="numeric"
                  value={fmt(hype.onlineMax)}
                  onChange={(e) => setHype({ ...hype, onlineMax: num(e.target.value) })}
                />
              </label>
            </div>

            <h3>排行榜人气（单独开关）</h3>
            <p className="muted small">
              在首页消耗排行榜前八里混入虚拟玩家（不能点开资料卡）。只影响显示：结算和奖励 Key
              只看真实账本，真实玩家按真实名次领奖，不会被虚拟玩家挤掉。玩家自己的名次会算上排在他前面的虚拟玩家。
              虚拟玩家每个周期换一批，消耗数随时间上涨，周期结束时第一名大约到下面填的数（周榜
              ×4）。
            </p>
            <div className="row">
              <label className="check">
                <input
                  type="checkbox"
                  checked={hype.leaderboard}
                  onChange={(e) => setHype({ ...hype, leaderboard: e.target.checked })}
                />{' '}
                开启排行榜人气
              </label>
            </div>
            <div className="tiles">
              <label>
                虚拟玩家人数（1–8）
                <input
                  inputMode="numeric"
                  value={hype.leaderboardBots}
                  onChange={(e) => setHype({ ...hype, leaderboardBots: num(e.target.value) })}
                />
              </label>
              <label>
                日榜第一名消耗（Sun）
                <input
                  inputMode="numeric"
                  value={fmt(hype.leaderboardTopDay)}
                  onChange={(e) => setHype({ ...hype, leaderboardTopDay: num(e.target.value) })}
                />
              </label>
            </div>
            <div className="row">
              <button className="primary">保存人气展示</button>
              {note('hype')}
            </div>
          </form>
        </section>
      )}
    </>
  );
}
