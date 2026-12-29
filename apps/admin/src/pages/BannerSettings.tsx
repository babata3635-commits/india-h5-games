import { Fragment, useEffect, useState } from 'react';
import { api } from '../api';
import { useLoad, type PageProps } from './common';
import { PixelFields, type PartnerPixel } from './PixelFields';

// 游戏界面挂屏广告（运营设置页里的一块）：手机端游戏上方横幅，电脑端竖屏游戏左侧竖幅（右侧固定放 6 个其他游戏卡片）。
// 多张图按间隔轮播，图可以是 GIF / 动图 WebP。没配图时大厅放自家游戏图。竞猜游戏页不显示。

interface Creative {
  id: string;
  image: string;
  link: string;
  weight: number;
  enabled: boolean;
  advertiser?: string;
  pixel?: PartnerPixel;
}
interface Banner {
  enabled: boolean;
  showToRegistered: boolean;
  rotateSec: number;
  creatives: Creative[];
  side: Creative[];
}
type ListKey = 'creatives' | 'side';

const num = (s: string) => Number(s.replace(/[,_\s]/g, '')) || 0;

export function BannerSettings({ conn }: PageProps) {
  const load = useLoad<{ banner?: Banner }>(conn, '/admin/settings');
  const [b, setB] = useState<Banner | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (load.data?.banner) setB(load.data.banner);
  }, [load.data]);
  if (!b) return null;

  const list = (k: ListKey) => b[k] ?? [];
  const setList = (k: ListKey, v: Creative[]) => setB({ ...b, [k]: v });
  const setCreative = (k: ListKey, i: number, patch: Partial<Creative>) =>
    setList(
      k,
      list(k).map((c, j) => (j === i ? { ...c, ...patch } : c)),
    );
  const move = (k: ListKey, i: number, d: -1 | 1) => {
    const next = [...list(k)];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j]!, next[i]!];
    setList(k, next);
  };
  const table = (k: ListKey, preview: { width: number; height: number }) => (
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
            <th>启用</th>
            <th>顺序</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {list(k).map((c, i) => (
            <Fragment key={i}>
              <tr>
                <td>
                  {c.image.startsWith('https://') && (
                    <img
                      src={c.image}
                      alt=""
                      style={{ ...preview, objectFit: 'cover', display: 'block' }}
                    />
                  )}
                </td>
                <td>
                  <input
                    value={c.image}
                    onChange={(e) => setCreative(k, i, { image: e.target.value.trim() })}
                  />
                </td>
                <td>
                  <input
                    value={c.link}
                    onChange={(e) => setCreative(k, i, { link: e.target.value.trim() })}
                  />
                </td>
                <td>
                  <input
                    style={{ width: 110 }}
                    placeholder="自家广告"
                    value={c.advertiser ?? ''}
                    onChange={(e) => setCreative(k, i, { advertiser: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    type="checkbox"
                    checked={c.enabled}
                    onChange={(e) => setCreative(k, i, { enabled: e.target.checked })}
                  />
                </td>
                <td>
                  <button type="button" className="link" onClick={() => move(k, i, -1)}>
                    ↑
                  </button>
                  <button type="button" className="link" onClick={() => move(k, i, 1)}>
                    ↓
                  </button>
                </td>
                <td>
                  <button
                    type="button"
                    className="link"
                    onClick={() =>
                      setList(
                        k,
                        list(k).filter((_, j) => j !== i),
                      )
                    }
                  >
                    删除
                  </button>
                </td>
              </tr>
              <tr>
                <td colSpan={7}>
                  <PixelFields
                    placement={k === 'side' ? 'side' : 'bar'}
                    id={c.id}
                    value={c.pixel}
                    onChange={(pixel) => setCreative(k, i, { pixel })}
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
          setList(k, [
            ...list(k),
            { id: `bn${Date.now().toString(36)}`, image: '', link: '', weight: 1, enabled: true },
          ])
        }
      >
        + 加一张广告图
      </button>
    </>
  );

  return (
    <section className="card">
      <h2>游戏界面挂屏广告</h2>
      <p className="muted small">
        挂在游戏界面上的广告位，进游戏就能看到、不用滑动。手机端：游戏上方一条横幅（旁边是返回主页键和玩法说明）。
        电脑端：竖屏游戏左侧一个竖幅，右侧是 6
        个其他游戏卡片；全屏时只显示游戏。多张图按顺序轮播（可以用 GIF 或动图
        WebP），点击在新窗口打开。所有游戏页（含竞猜游戏）都显示。玩家可以点广告右上角的 X
        关掉，关掉后游戏自动全屏。
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setMsg(null);
          try {
            setB(await api<Banner>(conn, 'PUT', '/admin/settings/banner', b));
            setMsg({ ok: true, text: '已保存，大厅约 1 分钟内生效' });
          } catch (err) {
            setMsg({ ok: false, text: (err as Error).message });
          }
        }}
      >
        <div className="row">
          <label className="check">
            <input
              type="checkbox"
              checked={b.enabled}
              onChange={(e) => setB({ ...b, enabled: e.target.checked })}
            />{' '}
            开启挂屏广告
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={b.showToRegistered}
              onChange={(e) => setB({ ...b, showToRegistered: e.target.checked })}
            />{' '}
            注册用户也显示（不勾 = 只给游客看）
          </label>
          <label>
            轮播间隔（秒，2–120）
            <input
              inputMode="numeric"
              style={{ width: 100 }}
              value={b.rotateSec}
              onChange={(e) => setB({ ...b, rotateSec: num(e.target.value) })}
            />
          </label>
        </div>
        <h3>手机端：游戏上方横幅</h3>
        {table('creatives', { width: 160, height: 25 })}
        <p className="muted small">
          尺寸 640×100（约 6.4:1），手机上显示约 330×56；比例不同会被裁掉上下或左右。
        </p>
        <h3>电脑端：游戏左侧竖幅</h3>
        {table('side', { width: 50, height: 100 })}
        <p className="muted small">
          尺寸 300×600（1:2），显示宽 220–250、高和游戏一样（约 600–740）。右侧固定是 6
          个其他游戏卡片。横屏游戏两侧没有空间，电脑端也用上面的横幅。
        </p>
        <p className="muted small">
          某一组没配图（或都没启用）时，那个位置放自家游戏的图（推荐其他游戏，点了进那款游戏）。图片要放在能公开访问的
          https 地址上。
        </p>
        <div className="row">
          <button className="primary">保存挂屏广告</button>
          {msg && <span className={msg.ok ? 'ok' : 'error'}>{msg.text}</span>}
        </div>
      </form>
    </section>
  );
}
