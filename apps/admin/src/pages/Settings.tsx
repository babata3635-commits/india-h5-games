import { Fragment, useEffect, useState } from 'react';
import { api, fmt } from '../api';
import { AccessSettings } from './AccessSettings';
import { BannerSettings } from './BannerSettings';
import { PixelFields, type PartnerPixel } from './PixelFields';
import { PopupSettings } from './PopupSettings';
import { SignupBadgeSettings } from './SignupBadgeSettings';
import { Status, useLoad, type PageProps } from './common';

// 运营设置：新人奖励（游客启动游戏送、注册送、每个 IP 每天上限）和大厅弹窗广告（人气展示在单独的「人气展示」页）。
// 存在 sun-api 的 app_settings 表，大厅每次打开页面读 GET /v1/promo（最多缓存 1 分钟）。

interface Bonus {
  guestStart: number;
  register: number;
  perIpPerDay: number;
  pwSignupPerDevice: number;
  pwSignupPerIp: number;
}
interface Creative {
  id: string;
  image: string;
  link: string;
  weight: number;
  enabled: boolean;
  advertiser?: string;
  pixel?: PartnerPixel;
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

const num = (s: string) => Number(s.replace(/[,_\s]/g, '')) || 0;

export function Settings({ conn }: PageProps) {
  const load = useLoad<{ bonus: Bonus; ads: Ads }>(conn, '/admin/settings');
  const [bonus, setBonus] = useState<Bonus | null>(null);
  const [ads, setAds] = useState<Ads | null>(null);
  const [msg, setMsg] = useState<{ part: string; ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (load.data) {
      setBonus(load.data.bonus);
      setAds(load.data.ads);
    }
  }, [load.data]);

  const save = async (part: 'bonus' | 'ads', value: unknown) => {
    setMsg(null);
    try {
      const v = await api<Bonus | Ads>(conn, 'PUT', `/admin/settings/${part}`, value);
      if (part === 'bonus') setBonus(v as Bonus);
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
      <PopupSettings conn={conn} />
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
              <label>
                每台设备用用户名注册最多（个，0 = 不限）
                <input
                  inputMode="numeric"
                  value={bonus.pwSignupPerDevice}
                  onChange={(e) => setBonus({ ...bonus, pwSignupPerDevice: num(e.target.value) })}
                />
              </label>
              <label>
                每个 IP 每天用用户名注册最多（个，0 = 不限）
                <input
                  inputMode="numeric"
                  value={bonus.pwSignupPerIp}
                  onChange={(e) => setBonus({ ...bonus, pwSignupPerIp: num(e.target.value) })}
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
                进游戏时弹（新玩家玩完第一局后才开始）
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={ads.onGameOver}
                  onChange={(e) => setAds({ ...ads, onGameOver: e.target.checked })}
                />{' '}
                一局结束时弹（第二局起）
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
                      <th title="投放这条广告的商家，用来在「商家广告」页按商家汇总展示和点击、生成报数链接">
                        商家（可空）
                      </th>
                      <th>权重 1–100</th>
                      <th>启用</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {ads.creatives.map((c, i) => (
                      <Fragment key={i}>
                        <tr>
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
                              style={{ width: 110 }}
                              placeholder="自家广告"
                              value={c.advertiser ?? ''}
                              onChange={(e) => setCreative(i, { advertiser: e.target.value })}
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
                                setAds({
                                  ...ads,
                                  creatives: ads.creatives.filter((_, j) => j !== i),
                                })
                              }
                            >
                              删除
                            </button>
                          </td>
                        </tr>
                        <tr>
                          <td colSpan={7}>
                            <PixelFields
                              placement="popup"
                              id={c.id}
                              value={c.pixel}
                              onChange={(pixel) => setCreative(i, { pixel })}
                            />
                          </td>
                        </tr>
                      </Fragment>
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

      <SignupBadgeSettings conn={conn} />
      <BannerSettings conn={conn} />
      <AccessSettings conn={conn} />
    </>
  );
}
