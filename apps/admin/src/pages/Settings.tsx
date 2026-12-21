import { useEffect, useState } from 'react';
import { api, fmt } from '../api';
import { BannerSettings } from './BannerSettings';
import { Status, useLoad, type PageProps } from './common';

// 运营设置：新人奖励（游客启动游戏送、注册送、每个 IP 每天上限）、大厅弹窗广告、人气展示。
// 存在 sun-api 的 app_settings 表，大厅每次打开页面读 GET /v1/promo（最多缓存 1 分钟）。

interface Bonus {
  guestStart: number;
  register: number;
  perIpPerDay: number;
}
interface Creative {
  id: string;
  image: string;
  link: string;
  weight: number;
  enabled: boolean;
}
interface Ads {
  enabled: boolean;
  onEnterGame: boolean;
  onGameOver: boolean;
  showToRegistered: boolean;
  minIntervalSec: number;
  maxPerDay: number;
  closeAfterSec: number;
  source: 'images' | 'code';
  creatives: Creative[];
  code: string;
}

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

export function Settings({ conn }: PageProps) {
  const load = useLoad<{ bonus: Bonus; ads: Ads; hype: Hype }>(conn, '/admin/settings');
  const [hype, setHype] = useState<Hype | null>(null);
  const [bonus, setBonus] = useState<Bonus | null>(null);
  const [ads, setAds] = useState<Ads | null>(null);
  const [msg, setMsg] = useState<{ part: string; ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (load.data) {
      setBonus(load.data.bonus);
      setAds(load.data.ads);
      setHype(load.data.hype);
    }
  }, [load.data]);

  const save = async (part: 'bonus' | 'ads' | 'hype', value: unknown) => {
    setMsg(null);
    try {
      const v = await api<Bonus | Ads | Hype>(conn, 'PUT', `/admin/settings/${part}`, value);
      if (part === 'bonus') setBonus(v as Bonus);
      else if (part === 'hype') setHype(v as Hype);
      else setAds(v as Ads);
      setMsg({ part, ok: true, text: '已保存，大厅约 1 分钟内生效' });
    } catch (e) {
      setMsg({ part, ok: false, text: (e as Error).message });
    }
  };
  const note = (part: string) =>
    msg?.part === part && <span className={msg.ok ? 'ok' : 'error'}>{msg.text}</span>;

  const setCreative = (i: number, patch: Partial<Creative>) =>
    ads &&
    setAds({ ...ads, creatives: ads.creatives.map((c, j) => (j === i ? { ...c, ...patch } : c)) });

  return (
    <>
      <Status {...load} />
      {bonus && (
        <section className="card">
          <h2>新人奖励</h2>
          <p className="muted small">
            游客第一次启动游戏自动送一笔（大厅放金币动画、余额滚动加上去），注册（游客升级或新注册）再送一笔。
            每个账号每种奖励只发一次；同一个 IP 每天最多发几次（两种奖励分开算），超过的不发。填 0 =
            不送。 游客把送的 Sun 花完时，大厅会挡住游戏要求注册。
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save('bonus', bonus);
            }}
          >
            <div className="tiles">
              <label>
                游客启动游戏送（Sun）
                <input
                  inputMode="numeric"
                  value={fmt(bonus.guestStart)}
                  onChange={(e) => setBonus({ ...bonus, guestStart: num(e.target.value) })}
                />
              </label>
              <label>
                注册送（Sun）
                <input
                  inputMode="numeric"
                  value={fmt(bonus.register)}
                  onChange={(e) => setBonus({ ...bonus, register: num(e.target.value) })}
                />
              </label>
              <label>
                每个 IP 每天最多（次）
                <input
                  inputMode="numeric"
                  value={bonus.perIpPerDay}
                  onChange={(e) => setBonus({ ...bonus, perIpPerDay: num(e.target.value) })}
                />
              </label>
            </div>
            <div className="row">
              <button className="primary">保存新人奖励</button>
              {note('bonus')}
            </div>
          </form>
        </section>
      )}

      {ads && (
        <section className="card">
          <h2>弹窗广告</h2>
          <p className="muted small">
            在游戏页弹出，显示期间游戏暂停，到秒数后才能关。频率按每台设备计。
            「图片广告」填自己的图片和跳转地址（都要
            https），按权重随机出一条；「第三方广告代码」粘贴广告平台给的 HTML/JS
            代码，放在隔离的框里运行（拿不到玩家的登录信息和余额）。
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save('ads', ads);
            }}
          >
            <div className="row">
              <label className="check">
                <input
                  type="checkbox"
                  checked={ads.enabled}
                  onChange={(e) => setAds({ ...ads, enabled: e.target.checked })}
                />{' '}
                开启弹窗广告
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={ads.onEnterGame}
                  onChange={(e) => setAds({ ...ads, onEnterGame: e.target.checked })}
                />{' '}
                进游戏时弹
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={ads.onGameOver}
                  onChange={(e) => setAds({ ...ads, onGameOver: e.target.checked })}
                />{' '}
                一局结束时弹
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={ads.showToRegistered}
                  onChange={(e) => setAds({ ...ads, showToRegistered: e.target.checked })}
                />{' '}
                注册用户也弹（不勾 = 只给游客看）
              </label>
            </div>
            <div className="tiles">
              <label>
                两次至少间隔（秒）
                <input
                  inputMode="numeric"
                  value={ads.minIntervalSec}
                  onChange={(e) => setAds({ ...ads, minIntervalSec: num(e.target.value) })}
                />
              </label>
              <label>
                每人每天最多（次，0 = 不限）
                <input
                  inputMode="numeric"
                  value={ads.maxPerDay}
                  onChange={(e) => setAds({ ...ads, maxPerDay: num(e.target.value) })}
                />
              </label>
              <label>
                几秒后才能关
                <input
                  inputMode="numeric"
                  value={ads.closeAfterSec}
                  onChange={(e) => setAds({ ...ads, closeAfterSec: num(e.target.value) })}
                />
              </label>
              <label>
                广告来源
                <select
                  value={ads.source}
                  onChange={(e) => setAds({ ...ads, source: e.target.value as Ads['source'] })}
                >
                  <option value="images">图片广告</option>
                  <option value="code">第三方广告代码</option>
                </select>
              </label>
            </div>

            {ads.source === 'images' ? (
              <>
                <table>
                  <thead>
                    <tr>
                      <th>预览</th>
                      <th>图片地址（https）</th>
                      <th>点击跳转（https，可空）</th>
                      <th>权重 1–100</th>
                      <th>启用</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {ads.creatives.map((c, i) => (
                      <tr key={i}>
                        <td>
                          {c.image.startsWith('https://') && (
                            <img
                              src={c.image}
                              alt=""
                              style={{ width: 64, height: 64, objectFit: 'cover' }}
                            />
                          )}
                        </td>
                        <td>
                          <input
                            value={c.image}
                            onChange={(e) => setCreative(i, { image: e.target.value.trim() })}
                          />
                        </td>
                        <td>
                          <input
                            value={c.link}
                            onChange={(e) => setCreative(i, { link: e.target.value.trim() })}
                          />
                        </td>
                        <td>
                          <input
                            inputMode="numeric"
                            style={{ width: 70 }}
                            value={c.weight}
                            onChange={(e) => setCreative(i, { weight: num(e.target.value) })}
                          />
                        </td>
                        <td>
                          <input
                            type="checkbox"
                            checked={c.enabled}
                            onChange={(e) => setCreative(i, { enabled: e.target.checked })}
                          />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="link"
                            onClick={() =>
                              setAds({ ...ads, creatives: ads.creatives.filter((_, j) => j !== i) })
                            }
                          >
                            删除
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <button
                  type="button"
                  onClick={() =>
                    setAds({
                      ...ads,
                      creatives: [
                        ...ads.creatives,
                        {
                          id: `ad${Date.now().toString(36)}`,
                          image: '',
                          link: '',
                          weight: 1,
                          enabled: true,
                        },
                      ],
                    })
                  }
                >
                  + 加一条图片广告
                </button>
                <p className="muted small">
                  图片建议竖版或方形，宽 720 左右；图片要放在能公开访问的 https 地址上。
                </p>
              </>
            ) : (
              <label>
                第三方广告代码（HTML/JS，最多 20000 字）
                <textarea
                  rows={8}
                  value={ads.code}
                  onChange={(e) => setAds({ ...ads, code: e.target.value })}
                  placeholder='<script src="https://广告平台/xxx.js"></script>'
                />
              </label>
            )}
            <div className="row">
              <button className="primary">保存广告设置</button>
              {note('ads')}
            </div>
          </form>
        </section>
      )}

      <BannerSettings conn={conn} />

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
