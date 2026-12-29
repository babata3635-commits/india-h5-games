import { useEffect, useMemo, useState } from 'react';
import { api, download, fmt, fmtTime, toCsv } from '../api';
import { Status, useLoad, type PageProps } from './common';

// 投放数据：广告像素 ID（Meta / Google / TikTok）和服务端回传开关，按渠道和广告系列看投放效果，
// 以及回传给广告平台的结果。说明见 docs/integration/ad-tracking.md。

interface TrackingCfg {
  enabled: boolean;
  metaPixelId: string;
  ga4Id: string;
  googleAdsId: string;
  googleAdsSignupLabel: string;
  googleAdsRedeemLabel: string;
  googleAdsEngagedLabel: string;
  tiktokPixelId: string;
  serverSide: boolean;
  metaTestCode: string;
  tiktokTestCode: string;
}
interface ReportRow {
  source: string;
  campaign: string;
  events: Record<string, { count: number; value: number }>;
}
interface Summary {
  n: number;
  median: number | null;
  avg: number | null;
}
interface VisitReport {
  items: {
    source: string;
    campaign: string;
    game: string;
    visits: number;
    load: Summary;
    ready: Summary;
    readyCount: number;
    playCount: number;
    stay: Summary;
  }[];
  truncated: boolean;
}
interface ConvLog {
  items: {
    at: number;
    userId: string;
    event: string;
    platform: string;
    ok: number;
    status: number;
    detail: string;
  }[];
  last24h: { platform: string; ok: number; failed: number }[];
  secrets: { meta: boolean; tiktok: boolean; ga4: boolean };
}

/** 印度时间的今天 / n 天前 */
const istDay = (offsetDays = 0) =>
  new Date(Date.now() + 5.5 * 3_600_000 - offsetDays * 86_400_000).toISOString().slice(0, 10);

const COLS: { key: string; name: string; value?: boolean }[] = [
  { key: 'first_open', name: '新访客' },
  { key: 'game_start', name: '游戏加载好' },
  { key: 'real_play', name: '真的在玩' },
  { key: 'howto_done', name: '进到游戏' },
  { key: 'step_play', name: '开始第一局' },
  { key: 'step_move1', name: '第1杆' },
  { key: 'step_move5', name: '第5杆' },
  { key: 'game_over', name: '玩完局数' },
  { key: 'engaged', name: '玩满3局' },
  { key: 'badge_show', name: '好礼按钮出现' },
  { key: 'badge_tap', name: '好礼按钮点击' },
  { key: 'sign_up', name: '注册' },
  { key: 'redeem', name: '兑换次数' },
  { key: 'redeem$', name: '兑换 Sun', value: true },
  { key: 'share', name: '分享' },
  { key: 'cohort_users', name: '新用户(建档)' },
  { key: 'cohort_spend$', name: '新用户消耗 Sun', value: true },
];
const cell = (r: ReportRow, key: string) => {
  const v = key.endsWith('$');
  const e = r.events[v ? key.slice(0, -1) : key];
  return e ? (v ? e.value : e.count) : 0;
};
const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : '—');

const secs = (s: Summary) => (s.n ? `${s.median} / ${s.avg}` : '—');

const FIELDS: { key: keyof TrackingCfg; name: string; hint: string }[] = [
  { key: 'metaPixelId', name: 'Meta 像素 ID', hint: '纯数字，事件管理工具 → 数据源' },
  { key: 'ga4Id', name: 'GA4 衡量 ID', hint: 'G-XXXXXXX' },
  { key: 'googleAdsId', name: 'Google Ads 转化 ID', hint: 'AW-123456789' },
  { key: 'googleAdsSignupLabel', name: 'Google Ads 注册转化标签', hint: '“AW-…/” 后面那段' },
  { key: 'googleAdsRedeemLabel', name: 'Google Ads 兑换转化标签', hint: '可空' },
  { key: 'googleAdsEngagedLabel', name: 'Google Ads 玩满3局转化标签', hint: '可空' },
  { key: 'tiktokPixelId', name: 'TikTok 像素代码', hint: '大写字母+数字' },
  { key: 'metaTestCode', name: 'Meta 测试事件代码', hint: '联调时填，上线清空' },
  { key: 'tiktokTestCode', name: 'TikTok 测试事件代码', hint: '联调时填，上线清空' },
];

export function Tracking({ conn }: PageProps) {
  const settings = useLoad<{ tracking: TrackingCfg }>(conn, '/admin/settings');
  const [cfg, setCfg] = useState<TrackingCfg | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (settings.data) setCfg(settings.data.tracking);
  }, [settings.data]);

  const [from, setFrom] = useState(istDay(6));
  const [to, setTo] = useState(istDay());
  const [by, setBy] = useState<'campaign' | 'source'>('campaign');
  const report = useLoad<{ items: ReportRow[] }>(
    conn,
    `/admin/tracking/report?from=${from}&to=${to}&by=${by}`,
  );
  const [adsOnly, setAdsOnly] = useState(true);
  const visits = useLoad<VisitReport>(
    conn,
    `/admin/tracking/visits?from=${from}&to=${to}${adsOnly ? '&ads=1' : ''}`,
  );
  const log = useLoad<ConvLog>(conn, '/admin/tracking/conversions');

  const total = useMemo(() => {
    const t: ReportRow = { source: '合计', campaign: '', events: {} };
    for (const r of report.data?.items ?? [])
      for (const [k, v] of Object.entries(r.events)) {
        const x = (t.events[k] ??= { count: 0, value: 0 });
        x.count += v.count;
        x.value += v.value;
      }
    return t;
  }, [report.data]);

  const save = async () => {
    if (!cfg) return;
    setMsg(null);
    try {
      setCfg(await api<TrackingCfg>(conn, 'PUT', '/admin/settings/tracking', cfg));
      setMsg({ ok: true, text: '已保存，大厅约 1 分钟内生效' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };

  const rows = report.data?.items ?? [];
  const exportCsv = () =>
    download(
      `投放数据_${from}_${to}.csv`,
      toCsv([
        ['来源', '广告系列', ...COLS.map((c) => c.name), '注册率'],
        ...[...rows, total].map((r) => [
          r.source,
          r.campaign,
          ...COLS.map((c) => cell(r, c.key)),
          pct(cell(r, 'sign_up'), cell(r, 'first_open')),
        ]),
      ]),
    );

  return (
    <>
      <section className="card">
        <h2>投放效果</h2>
        <p className="muted small">
          按印度时间统计。来源 = 落地链接里的 utm_source（没有时按 fbclid/gclid/ttclid
          或来源网站推断，share = 玩家分享出去的链接），广告系列 = utm_campaign。
          “新用户(建档)/新用户消耗”是这段时间里新来的账号到现在一共花了多少
          Sun，用来比较各渠道用户质量。 注册、兑换由服务端记，其余由大厅上报。
        </p>
        <div className="row">
          <label>
            从
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            到
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <label>
            分组
            <select value={by} onChange={(e) => setBy(e.target.value as 'campaign' | 'source')}>
              <option value="campaign">来源 + 广告系列</option>
              <option value="source">只按来源</option>
            </select>
          </label>
          <button onClick={() => void report.reload()}>刷新</button>
          <button onClick={exportCsv} disabled={!rows.length}>
            导出 CSV
          </button>
        </div>
        <Status {...report} />
        {report.data && (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>来源</th>
                  {by === 'campaign' && <th>广告系列</th>}
                  {COLS.map((c) => (
                    <th key={c.key}>{c.name}</th>
                  ))}
                  <th>注册率</th>
                </tr>
              </thead>
              <tbody>
                {[...rows, total].map((r, i) => (
                  <tr key={i} className={r === total ? 'total' : undefined}>
                    <td>{r.source}</td>
                    {by === 'campaign' && <td>{r.campaign || '—'}</td>}
                    {COLS.map((c) => (
                      <td key={c.key} className="num">
                        {fmt(cell(r, c.key))}
                      </td>
                    ))}
                    <td className="num">{pct(cell(r, 'sign_up'), cell(r, 'first_open'))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && <p className="muted">这段时间还没有数据。</p>}
          </div>
        )}
      </section>

      <section className="card">
        <h2>打开速度和停留</h2>
        <p className="muted small">
          日期用上面选的。秒数是“中位数 /
          平均数”，从打开网页算起；停留只算页面在前台的时间。“能玩”是游戏菜单出来了，
          “点开始”是真的开了一局；从广告进打飞机、弹珠会自动开局，玩家动手了才算。同一个人打开几次算几次。
        </p>
        <div className="row">
          <label className="check">
            <input
              type="checkbox"
              checked={adsOnly}
              onChange={(e) => setAdsOnly(e.target.checked)}
            />{' '}
            只看广告点击（排除 Meta 审核访问）
          </label>
          <button onClick={() => void visits.reload()}>刷新</button>
        </div>
        <Status {...visits} />
        {visits.data && (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>来源</th>
                  <th>广告系列</th>
                  <th>游戏</th>
                  <th>打开次数</th>
                  <th>加载好（秒）</th>
                  <th>能玩（秒）</th>
                  <th>等到能玩</th>
                  <th>点开始</th>
                  <th>停留（秒）</th>
                </tr>
              </thead>
              <tbody>
                {visits.data.items.map((r) => (
                  <tr key={`${r.source}|${r.campaign}|${r.game}`}>
                    <td>{r.source}</td>
                    <td>{r.campaign || '—'}</td>
                    <td>{r.game}</td>
                    <td className="num">{fmt(r.visits)}</td>
                    <td className="num">{secs(r.load)}</td>
                    <td className="num">{secs(r.ready)}</td>
                    <td className="num">
                      {fmt(r.readyCount)}（{pct(r.readyCount, r.visits)}）
                    </td>
                    <td className="num">
                      {fmt(r.playCount)}（{pct(r.playCount, r.visits)}）
                    </td>
                    <td className="num">{secs(r.stay)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!visits.data.items.length && <p className="muted">这段时间还没有数据。</p>}
            {visits.data.truncated && <p className="muted">数据太多，只算了最近 20,000 次打开。</p>}
          </div>
        )}
      </section>

      <Status {...settings} />
      {cfg && (
        <section className="card">
          <h2>像素与回传设置</h2>
          <p className="muted small">
            填了哪家的 ID 就加载哪家的像素，没填的不加载。打开“服务端回传”后，注册、兑换、玩满 3
            局会由服务器再发一次给 Meta / TikTok / GA4（和浏览器像素用同一个事件 ID
            去重，广告拦截插件拦不住）， 还需要在 Cloudflare 的 sun-api Worker 里设密钥
            META_CAPI_TOKEN、TIKTOK_EVENTS_TOKEN、GA4_API_SECRET。 竞猜游戏页面不发任何像素事件。
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <div className="row">
              <label className="check">
                <input
                  type="checkbox"
                  checked={cfg.enabled}
                  onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })}
                />{' '}
                开启广告像素
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={cfg.serverSide}
                  onChange={(e) => setCfg({ ...cfg, serverSide: e.target.checked })}
                />{' '}
                服务端回传
              </label>
            </div>
            <div className="tiles">
              {FIELDS.map((f) => (
                <label key={f.key}>
                  {f.name}
                  <input
                    value={cfg[f.key] as string}
                    placeholder={f.hint}
                    onChange={(e) => setCfg({ ...cfg, [f.key]: e.target.value.trim() })}
                  />
                </label>
              ))}
            </div>
            <div className="row">
              <button className="primary">保存投放设置</button>
              {msg && <span className={msg.ok ? 'ok' : 'error'}>{msg.text}</span>}
            </div>
          </form>
        </section>
      )}

      <section className="card">
        <h2>服务端回传记录</h2>
        <Status {...log} />
        {log.data && (
          <>
            <p className="small">
              Worker 密钥：Meta {log.data.secrets.meta ? '✅ 已设' : '❌ 未设'} · TikTok{' '}
              {log.data.secrets.tiktok ? '✅ 已设' : '❌ 未设'} · GA4{' '}
              {log.data.secrets.ga4 ? '✅ 已设' : '❌ 未设'}
              {log.data.last24h.length > 0 && (
                <>
                  {' '}
                  · 24 小时：
                  {log.data.last24h
                    .map((s) => `${s.platform} 成功 ${s.ok} / 失败 ${s.failed}`)
                    .join('，')}
                </>
              )}
            </p>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>时间</th>
                    <th>平台</th>
                    <th>事件</th>
                    <th>用户</th>
                    <th>结果</th>
                  </tr>
                </thead>
                <tbody>
                  {log.data.items.map((x, i) => (
                    <tr key={i}>
                      <td>{fmtTime(x.at)}</td>
                      <td>{x.platform}</td>
                      <td>{x.event}</td>
                      <td className="mono">{x.userId}</td>
                      <td className={x.ok ? 'ok' : 'error'}>
                        {x.ok ? '成功' : `失败 ${x.status || ''} ${x.detail}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!log.data.items.length && <p className="muted">还没有回传记录。</p>}
            </div>
          </>
        )}
      </section>
    </>
  );
}
