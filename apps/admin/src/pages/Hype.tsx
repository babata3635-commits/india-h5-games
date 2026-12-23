import { useEffect, useState } from 'react';
import { api, fmt } from '../api';
import { Status, useLoad, type PageProps } from './common';
import { NoticeSettings, type Notice } from './Notice';

// 人气展示：首页在线人数、游戏卡「N 人在玩」、记录榜虚拟玩家；最上面是首页通知条（系统通知和人气通知）。
// 存在 sun-api 的 app_settings 表（key = hype），大厅读 GET /v1/promo（最多缓存 1 分钟）。

interface Hype {
  enabled: boolean;
  onlineMin: number;
  onlineMax: number;
  perGame: boolean;
  ticker: boolean;
  records: boolean;
  recordBots: number;
  recordTopLevel: number;
}

const num = (s: string) => Number(s.replace(/[,_\s]/g, '')) || 0;

export function HypeSettings({ conn }: PageProps) {
  const load = useLoad<{ hype: Hype; notice?: Notice; siteNotice?: Notice }>(
    conn,
    '/admin/settings',
  );
  const [hype, setHype] = useState<Hype | null>(null);
  // 已保存的人气设置：通知条里单独改「人气通知」开关时用它，不把下面没保存的改动一起带上
  const [saved, setSaved] = useState<Hype | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (load.data) {
      setHype(load.data.hype);
      setSaved(load.data.hype);
    }
  }, [load.data]);

  const save = async (_part: 'hype', value: unknown) => {
    setMsg(null);
    try {
      const v = await api<Hype>(conn, 'PUT', '/admin/settings/hype', value);
      setHype(v);
      setSaved(v);
      setMsg({ ok: true, text: '已保存，大厅约 1 分钟内生效' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };
  const saveTicker = async (ticker: boolean) => {
    const v = await api<Hype>(conn, 'PUT', '/admin/settings/hype', { ...saved, ticker });
    setSaved(v);
    setHype((h) => h && { ...h, ticker: v.ticker });
  };
  const note = (_part: string) =>
    msg && <span className={msg.ok ? 'ok' : 'error'}>{msg.text}</span>;

  return (
    <>
      <Status {...load} />
      {/* 后台和服务端分开发布：服务端还是旧版时没有 notice，先不显示 */}
      {saved && load.data?.notice && (
        <NoticeSettings
          conn={conn}
          initial={load.data.notice}
          hype={{ on: saved.enabled, ticker: saved.ticker, saveTicker }}
        />
      )}
      {load.data?.siteNotice && <NoticeSettings conn={conn} initial={load.data.siteNotice} />}
      {hype && (
        <section className="card">
          <h2>人气展示</h2>
          <p className="muted small">
            让大厅看起来更热闹：首页在线人数、自研游戏卡上「N
            人在玩」、通知条里的人气通知（某某通过第几关、升到什么军衔，开关在上面）。数字按印度时间变化（凌晨
            4 点接近下限、晚上 9 点接近上限），不写库、不影响余额。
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
            <h3>记录榜人气（单独开关）</h3>
            <p className="muted small">
              在 12 款游戏记录榜里混入虚拟玩家，只影响显示，记录榜不发奖。每款游戏的名单固定，
              成绩只涨不跌，约 45
              天慢慢涨到上限。真实玩家成绩相同时排在前面，名次会算上比他高的虚拟玩家。
              「最高关」用于关卡多的游戏；克朗棋、婚礼、Bhoot
              等关数少的游戏，以及比分数的游戏，按各自上限自动算。
            </p>
            <div className="row">
              <label className="check">
                <input
                  type="checkbox"
                  checked={hype.records}
                  onChange={(e) => setHype({ ...hype, records: e.target.checked })}
                />{' '}
                开启记录榜人气
              </label>
            </div>
            <div className="tiles">
              <label>
                每款虚拟玩家人数（1–10）
                <input
                  inputMode="numeric"
                  value={hype.recordBots}
                  onChange={(e) => setHype({ ...hype, recordBots: num(e.target.value) })}
                />
              </label>
              <label>
                虚拟第一名最高关（5–999）
                <input
                  inputMode="numeric"
                  value={hype.recordTopLevel}
                  onChange={(e) => setHype({ ...hype, recordTopLevel: num(e.target.value) })}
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
