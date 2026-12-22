import { useEffect, useState } from 'react';
import { api, fmt } from '../api';
import { Status, useLoad, type PageProps } from './common';

// 人气展示：首页在线人数、游戏卡「N 人在玩」、首页动态滚动条。
// 存在 sun-api 的 app_settings 表（key = hype），大厅读 GET /v1/promo（最多缓存 1 分钟）。

interface Hype {
  enabled: boolean;
  onlineMin: number;
  onlineMax: number;
  perGame: boolean;
  ticker: boolean;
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
            人在玩」、首页动态滚动条（某某通过第几关、升到什么军衔）。数字按印度时间变化（凌晨 4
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
