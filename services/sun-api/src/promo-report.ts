/** 商家报数页（GET /v1/report）：给在 SunQQ 投广告的商家看自己广告的展示、点击、看完，以及全站流量。英文。 */
import type { PromoRow } from './promo-stats';

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!,
  );
const n = (x: number) => (x ?? 0).toLocaleString('en-IN');
const pct = (a: number, b: number) => (b > 0 ? `${((a / b) * 100).toFixed(2)}%` : '–');
const PLACE: Record<string, string> = {
  popup: 'Pop-up (in game)',
  bar: 'Game-page banner (mobile)',
  side: 'Game-page side banner (desktop)',
  video: 'Rewarded video',
  badge: 'Button on the level-clear screen',
};

type Daily = {
  day: string;
  views: number;
  viewers: number;
  clicks: number;
  clickers: number;
  completes: number;
};
type Traffic = { day: string; visitors: number; fromMeta: number };

export function reportPage(d: {
  advertiser: string;
  /** 链接签名（已校验过，是十六进制） */
  k: string;
  from: string;
  to: string;
  days: number;
  rows: PromoRow[];
  daily: Daily[];
  traffic: Traffic[];
}) {
  const sum = (k: keyof Daily) => d.daily.reduce((s, r) => s + (r[k] as number), 0);
  const tot = {
    views: sum('views'),
    viewers: sum('viewers'),
    clicks: sum('clicks'),
    clickers: sum('clickers'),
    completes: sum('completes'),
  };
  const hasVideo = d.rows.some((r) => r.placement === 'video');
  const tile = (label: string, v: string) =>
    `<div class="t"><b>${v}</b><span>${label}</span></div>`;
  const ranges = [7, 30, 90]
    .map((k) =>
      k === d.days
        ? `<b>${k} days</b>`
        : `<a href="?a=${encodeURIComponent(d.advertiser)}&k=${encodeURIComponent(d.k)}&days=${k}">${k} days</a>`,
    )
    .join(' · ');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>SunQQ ad report · ${esc(d.advertiser)}</title>
<style>
body{margin:0;font:14px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f5f6fa;color:#1d2433}
main{max-width:960px;margin:0 auto;padding:20px 16px 40px}h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:28px 0 8px}
.m{color:#6b7385;font-size:13px}.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-top:16px}
.t{background:#fff;border:1px solid #e3e6ee;border-radius:10px;padding:12px}.t b{display:block;font-size:22px}.t span{color:#6b7385;font-size:12px}
.w{overflow-x:auto;background:#fff;border:1px solid #e3e6ee;border-radius:10px}table{border-collapse:collapse;width:100%;min-width:560px}
th,td{padding:8px 10px;text-align:right;border-bottom:1px solid #eef0f5;white-space:nowrap}th:first-child,td:first-child{text-align:left}
th{font-size:12px;color:#6b7385;font-weight:600;background:#fafbfd}tr:last-child td{border-bottom:0}a{color:#2856d8}
table.ad td:nth-child(2),table.ad th:nth-child(2){text-align:left}
code{background:#eef0f5;padding:1px 4px;border-radius:4px}
</style></head><body><main>
<h1>${esc(d.advertiser)} · SunQQ ad report</h1>
<div class="m">${esc(d.from)} – ${esc(d.to)} (India time) · ${ranges}</div>
<div class="tiles">
${tile('Impressions', n(tot.views))}${tile('People reached (daily unique)', n(tot.viewers))}${tile('Clicks', n(tot.clicks))}${tile('CTR', pct(tot.clicks, tot.views))}${hasVideo ? tile('Videos watched to the end', n(tot.completes)) : ''}
</div>

<h2>By ad</h2>
<div class="w"><table class="ad"><tr><th>Ad</th><th>Placement</th><th>Impressions</th><th>Reach</th><th>Clicks</th><th>Unique clickers</th><th>CTR</th>${hasVideo ? '<th>Watched to end</th>' : ''}</tr>
${d.rows.map((r) => `<tr><td>${esc(r.creativeId)}</td><td>${esc(PLACE[r.placement] ?? r.placement)}</td><td>${n(r.views)}</td><td>${n(r.viewers)}</td><td>${n(r.clicks)}</td><td>${n(r.clickers)}</td><td>${pct(r.clicks, r.views)}</td>${hasVideo ? `<td>${r.placement === 'video' ? n(r.completes) : '–'}</td>` : ''}</tr>`).join('') || '<tr><td colspan="8">No data yet.</td></tr>'}
</table></div>

<h2>By day</h2>
<div class="w"><table><tr><th>Day</th><th>Impressions</th><th>Reach</th><th>Clicks</th><th>Unique clickers</th><th>CTR</th>${hasVideo ? '<th>Watched to end</th>' : ''}</tr>
${d.daily.map((r) => `<tr><td>${esc(r.day)}</td><td>${n(r.views)}</td><td>${n(r.viewers)}</td><td>${n(r.clicks)}</td><td>${n(r.clickers)}</td><td>${pct(r.clicks, r.views)}</td>${hasVideo ? `<td>${n(r.completes)}</td>` : ''}</tr>`).join('') || '<tr><td colspan="7">No data yet.</td></tr>'}
</table></div>

<h2>SunQQ site traffic</h2>
<div class="w"><table><tr><th>Day</th><th>New visitors</th><th>From Meta ads (Facebook / Instagram)</th></tr>
${d.traffic.map((r) => `<tr><td>${esc(r.day)}</td><td>${n(r.visitors)}</td><td>${n(r.fromMeta)}</td></tr>`).join('') || '<tr><td colspan="3">No data yet.</td></tr>'}
</table></div>

<h2>Tracking sign-ups on your site</h2>
<p class="m">Every click on your ad opens your link with <code>utm_source=sunqq</code>, <code>utm_medium</code> = placement,
<code>utm_campaign</code> = ad id and a unique click id <code>sqclid</code>. Your own analytics or pixel (Meta, Google Analytics…)
can count sign-ups from visitors with <code>utm_source=sunqq</code>. If your link contains <code>{click_id}</code>, it is replaced with the click id.</p>
<p class="m">Impressions are counted when the ad is shown; one person counts at most 20 impressions and 5 clicks per ad per day. Reach and unique clickers are counted per day.</p>
</main></body></html>`;
}
