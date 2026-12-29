import { useMemo, useState } from 'react';
import { download, fmt, toCsv } from '../api';
import { Status, useLoad, type PageProps } from './common';

// 商家广告：在 SunQQ 投广告的商家，他们的广告展示、点击、看完了多少，以及发给商家的报数链接。
// 广告属于哪个商家，在「运营设置」弹窗广告、「游戏界面挂屏广告」、「任务大厅」视频里填「商家」那一列。
// 说明见 docs/contracts/promo-stats.md。

interface Row {
  advertiser: string;
  placement: 'popup' | 'bar' | 'side' | 'video' | 'badge';
  creativeId: string;
  views: number;
  viewers: number;
  clicks: number;
  clickers: number;
  completes: number;
}
interface Resp {
  rows: Row[];
  traffic: { day: string; visitors: number; fromMeta: number }[];
  advertisers: { advertiser: string; reportUrl: string }[];
}

const PLACE: Record<string, string> = {
  popup: '弹窗广告',
  bar: '游戏页横幅（手机）',
  side: '游戏页竖幅（电脑）',
  video: '视频（任务大厅/换道具）',
  badge: '过关面板按钮',
};
const istDay = (offsetDays = 0) =>
  new Date(Date.now() + 5.5 * 3_600_000 - offsetDays * 86_400_000).toISOString().slice(0, 10);
const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(2)}%` : '—');

export function PromoStats({ conn }: PageProps) {
  const [from, setFrom] = useState(istDay(6));
  const [to, setTo] = useState(istDay());
  const r = useLoad<Resp>(conn, `/admin/promo-stats?from=${from}&to=${to}`);
  const [copied, setCopied] = useState('');
  const rows = r.data?.rows ?? [];

  // 按商家合计
  const byAdv = useMemo(() => {
    const m = new Map<string, Row>();
    for (const x of rows) {
      const k = x.advertiser || '';
      const t = m.get(k) ?? {
        ...x,
        creativeId: '',
        views: 0,
        viewers: 0,
        clicks: 0,
        clickers: 0,
        completes: 0,
      };
      t.views += x.views;
      t.viewers += x.viewers;
      t.clicks += x.clicks;
      t.clickers += x.clickers;
      t.completes += x.completes;
      m.set(k, t);
    }
    return [...m.values()].sort((a, b) => b.views - a.views);
  }, [rows]);
  const links = new Map((r.data?.advertisers ?? []).map((a) => [a.advertiser, a.reportUrl]));

  const copy = async (name: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(name);
    } catch {
      window.prompt('复制这个链接发给商家', url);
    }
  };
  const exportCsv = () =>
    download(
      `商家广告_${from}_${to}.csv`,
      toCsv([
        [
          '商家',
          '位置',
          '广告 id',
          '展示',
          '看到人数(按天去重)',
          '点击',
          '点击人数',
          '点击率',
          '视频看完',
        ],
        ...rows.map((x) => [
          x.advertiser || '自家广告',
          PLACE[x.placement] ?? x.placement,
          x.creativeId,
          x.views,
          x.viewers,
          x.clicks,
          x.clickers,
          pct(x.clicks, x.views),
          x.completes,
        ]),
      ]),
    );

  return (
    <>
      <section className="card">
        <h2>商家广告</h2>
        <p className="muted small">
          给在 SunQQ
          投广告的商家报数。广告属于哪个商家，在「运营设置」弹窗广告、「游戏界面挂屏广告」和「任务大厅」视频的「商家」一列里填。
          展示 = 广告真的显示出来（同一个人同一条一天最多算 20 次）；点击一人一天最多算 5
          次；人数按天去重。 点广告会先经过我们的服务器计数，再跳到商家链接，链接上自动加
          utm_source=sunqq、utm_medium=位置、utm_campaign=广告 id 和点击 ID
          sqclid，商家用他们自己网站上的统计（他们自己的 Meta 像素、GA 等）看从 SunQQ
          来的人注册了多少。 商家链接里写 {'{click_id}'} 的会换成点击 ID。按印度时间统计。
        </p>
        <div className="row">
          <label>
            从 <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            到 <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <button type="button" onClick={() => void r.reload()}>
            刷新
          </button>
          <button type="button" onClick={exportCsv} disabled={!rows.length}>
            导出 CSV
          </button>
        </div>
        <Status error={r.error} loading={r.loading} />

        <h3>按商家</h3>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>商家</th>
                <th>展示</th>
                <th>看到人数</th>
                <th>点击</th>
                <th>点击人数</th>
                <th>点击率</th>
                <th>视频看完</th>
                <th>报数链接（发给商家，打开就能看最近 30 天）</th>
              </tr>
            </thead>
            <tbody>
              {byAdv.map((x) => {
                const url = x.advertiser ? links.get(x.advertiser) : undefined;
                return (
                  <tr key={x.advertiser}>
                    <td>{x.advertiser || <span className="muted">自家广告</span>}</td>
                    <td>{fmt(x.views)}</td>
                    <td>{fmt(x.viewers)}</td>
                    <td>{fmt(x.clicks)}</td>
                    <td>{fmt(x.clickers)}</td>
                    <td>{pct(x.clicks, x.views)}</td>
                    <td>{fmt(x.completes)}</td>
                    <td>
                      {url && (
                        <>
                          <button
                            type="button"
                            className="link"
                            onClick={() => void copy(x.advertiser, url)}
                          >
                            {copied === x.advertiser ? '已复制' : '复制链接'}
                          </button>{' '}
                          <a href={url} target="_blank" rel="noreferrer">
                            打开
                          </a>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
              {/* 填了商家名但这段时间还没数据的，也给链接 */}
              {[...links.entries()]
                .filter(([n]) => !byAdv.some((x) => x.advertiser === n))
                .map(([n, url]) => (
                  <tr key={`l-${n}`}>
                    <td>{n}</td>
                    <td colSpan={6} className="muted">
                      这段时间还没有数据
                    </td>
                    <td>
                      <button type="button" className="link" onClick={() => void copy(n, url)}>
                        {copied === n ? '已复制' : '复制链接'}
                      </button>
                    </td>
                  </tr>
                ))}
              {!byAdv.length && !links.size && (
                <tr>
                  <td colSpan={8} className="muted">
                    还没有数据
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <h3>按广告</h3>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>商家</th>
                <th>位置</th>
                <th>广告 id</th>
                <th>展示</th>
                <th>看到人数</th>
                <th>点击</th>
                <th>点击人数</th>
                <th>点击率</th>
                <th>视频看完</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => (
                <tr key={`${x.placement}-${x.creativeId}`}>
                  <td>{x.advertiser || <span className="muted">自家广告</span>}</td>
                  <td>{PLACE[x.placement] ?? x.placement}</td>
                  <td>{x.creativeId}</td>
                  <td>{fmt(x.views)}</td>
                  <td>{fmt(x.viewers)}</td>
                  <td>{fmt(x.clicks)}</td>
                  <td>{fmt(x.clickers)}</td>
                  <td>{pct(x.clicks, x.views)}</td>
                  <td>{x.placement === 'video' ? fmt(x.completes) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h2>全站新访客（报数页里也给商家看）</h2>
        <p className="muted small">
          每天第一次打开 SunQQ 的人数，以及其中从 Meta 广告（Facebook /
          Instagram）来的。详细来源看「投放数据」。
        </p>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>日期</th>
                <th>新访客</th>
                <th>来自 Meta</th>
              </tr>
            </thead>
            <tbody>
              {(r.data?.traffic ?? []).map((d) => (
                <tr key={d.day}>
                  <td>{d.day}</td>
                  <td>{fmt(d.visitors)}</td>
                  <td>{fmt(d.fromMeta)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
