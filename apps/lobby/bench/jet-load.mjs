// 只用来比较打飞机几种加载方式的时间（不合并）。三个本机地址各自模拟延迟：网站、CDN、后台接口。
import http2 from 'node:http2';
import { createHash, X509Certificate } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, constants } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';
import { rewriteIndexForCdn } from '../../../scripts/game-cdn.mjs';

const lobby = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://sunqq.bench', CDN = 'https://cdn.bench', API = 'https://api.bench';
const IP = { site: '127.0.1.1', cdn: '127.0.1.2', api: '127.0.1.3' };
const sh = (...a) => execFileSync('sudo', a, { stdio: 'inherit' });

const VARIANTS = {
  'B bunny (live)': { cdn: 1 },
  'D bunny + early preload': { cdn: 1, pre: 1 },
  'P PR179, old line': { lite: 1 },
  'Q PR179 + bunny': { lite: 1, cdn: 1 },
  'R PR179 + bunny + early preload': { lite: 1, cdn: 1, pre: 1 },
};
// rtt 毫秒，rate mbit，cpu 降速倍数
const PROFILES = {
  typical: { site: 200, cdn: 70, api: 200, rate: 5, cpu: 4 },
  slow: { site: 320, cdn: 180, api: 320, rate: 1.6, cpu: 6 },
};
const ROUNDS = Number(process.env.ROUNDS || 5);

let V = {};
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', webp: 'image/webp', png: 'image/png', svg: 'image/svg+xml', woff2: 'font/woff2', ogg: 'audio/ogg', mp3: 'audio/mpeg', ico: 'image/x-icon' };
const br = new Map();
const pack = (key, buf) => {
  if (!br.has(key)) br.set(key, brotliCompressSync(buf, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }));
  return br.get(key);
};
const assetsDir = path.join(lobby, 'public/games/jet/assets');
const first = readdirSync(assetsDir).filter((f) => /^(jet|ui|logo|bg_jet_(0|1|menu)|clouds_\d)-.*\.webp$/.test(f));
const rawIndex = readFileSync(path.join(lobby, 'public/games/jet/index.html'), 'utf8');
const js = [...rawIndex.matchAll(/(?:src|href)="(\.\.?\/[^"]+\.js)"/g)].map((m) => new URL(m[1], 'https://x/games/jet/').pathname);
console.log('first images', first, 'js', js);

function file(host, p) {
  const next = '.next';
  if (host === 'site' && p === '/game/jet') {
    const h = readFileSync(V.lite ? path.join(lobby, next, 'server/app/game/jet.html') : '/tmp/plain.html', 'utf8');
    if (V.lite !== undefined && !h.includes('__k24liteCfg')) throw new Error('lite page missing');
    const o = V.cdn ? CDN : '';
    let head = V.cdn ? `<link rel="preconnect" href="${CDN}" crossorigin="anonymous">` : '';
    if (V.pre) for (const u of [...js, ...first.map((f) => `/games/jet/assets/${f}`)]) head += `<link rel="preload" as="fetch" crossorigin="anonymous" href="${o}${u}">`;
    return Buffer.from(h.replace('<head>', () => `<head>${head}`));
  }
  if (host === 'site' && p === '/games/jet/index.html') return Buffer.from(V.cdn ? rewriteIndexForCdn(rawIndex, CDN, 'jet') : rawIndex);
  const f = p.startsWith('/_next/static/') ? path.join(lobby, next, decodeURIComponent(p.slice(6))) : path.join(lobby, 'public', decodeURIComponent(p));
  if (!f.startsWith(lobby) || !path.extname(f) || !existsSync(f)) return null;
  const buf = readFileSync(f);
  if (V.nowait && p === js.find((x) => x.includes('/index-'))) {
    const s = buf.toString(); const t = s.replace(/setTimeout\((\w+),4e3\)/g, 'setTimeout($1,0)');
    if (s === t) throw new Error('wallet wait not found');
    return Buffer.from(t);
  }
  return buf;
}
const tls = { key: readFileSync('/tmp/bench.key'), cert: readFileSync('/tmp/bench.crt'), allowHTTP1: true };
const spki = createHash('sha256').update(new X509Certificate(tls.cert).publicKey.export({ type: 'spki', format: 'der' })).digest('base64');
for (const host of ['site', 'cdn']) {
  http2.createSecureServer(tls, (req, res) => {
    const p = new URL(req.url, SITE).pathname;
    let body = file(host, p);
    if (!body) { res.writeHead(404, { 'access-control-allow-origin': '*' }); return res.end(); }
    const ext = path.extname(p).slice(1) || 'html';
    const h = { 'content-type': TYPES[ext] ?? 'application/octet-stream', 'access-control-allow-origin': '*', 'cache-control': /\/assets\/|_shared|_next\/static/.test(p) ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate' };
    if (['html', 'js', 'css', 'json', 'svg'].includes(ext)) { body = pack(`${host}${p}${JSON.stringify(V)}`, body); h['content-encoding'] = 'br'; }
    // 网页本身要经过网站的程序，多 40 毫秒
    setTimeout(() => { res.writeHead(200, h); res.end(body); }, ext === 'html' ? 40 : 3);
  }).listen(443, IP[host]);
}
// 后台接口：第一次问真的本地后台，之后重放同一个回答
const api = new Map(); let sentLog = [];
http2.createSecureServer(tls, async (req, res) => {
  const cors = { 'access-control-allow-origin': SITE, 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,PUT,DELETE', 'access-control-max-age': '86400' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const chunks = []; for await (const c of req) chunks.push(c);
  const key = `${req.method} ${req.url}`;
  if (/\/(track|visit)$/.test(req.url)) sentLog.push([req.url.slice(4), Buffer.concat(chunks).toString().slice(0, 700)]);
  if (!api.has(key)) {
    const r = await fetch(`http://127.0.0.1:8787${req.url}`, { method: req.method, headers: { 'content-type': 'application/json', origin: SITE, ...(req.headers.authorization ? { authorization: req.headers.authorization } : {}) }, body: chunks.length ? Buffer.concat(chunks) : undefined }).catch((e) => ({ status: 502, text: async () => String(e) }));
    let text0 = await r.text();
    if (req.url === '/v1/promo') { const o = JSON.parse(text0); o.tracking = { enabled: true, metaPixelId: '123456789012345', ga4Id: '', googleAdsId: '', tiktokPixelId: '' }; text0 = JSON.stringify(o); }
    api.set(key, [r.status, text0]);
    console.log('api', key, r.status);
  }
  const [status, text] = api.get(key);
  setTimeout(() => { res.writeHead(status, { ...cors, 'content-type': 'application/json' }); res.end(text); }, 60);
}).listen(443, IP.api);

function shape(p) {
  try { execFileSync('sudo', ['tc', 'qdisc', 'del', 'dev', 'lo', 'root'], { stdio: 'ignore' }); } catch { /* none */ }
  if (!p) return;
  sh('tc', 'qdisc', 'add', 'dev', 'lo', 'root', 'handle', '1:', 'htb');
  sh('tc', 'class', 'add', 'dev', 'lo', 'parent', '1:', 'classid', '1:1', 'htb', 'rate', `${p.rate}mbit`, 'burst', '15k');
  ['site', 'cdn', 'api'].forEach((h, i) => {
    const c = `1:1${i + 1}`;
    sh('tc', 'class', 'add', 'dev', 'lo', 'parent', '1:1', 'classid', c, 'htb', 'rate', `${p.rate / 3}mbit`, 'ceil', `${p.rate}mbit`, 'burst', '15k');
    sh('tc', 'qdisc', 'add', 'dev', 'lo', 'parent', c, 'netem', 'delay', `${p[h]}ms`, 'limit', '20000');
    sh('tc', 'filter', 'add', 'dev', 'lo', 'parent', '1:', 'protocol', 'ip', 'u32', 'match', 'ip', 'src', `${IP[h]}/32`, 'flowid', c);
  });
}

const rows = [];
async function run(name, prof, label) {
  V = VARIANTS[name];
  const browser = await chromium.launch({ args: [`--host-resolver-rules=MAP sunqq.bench ${IP.site},MAP cdn.bench ${IP.cdn},MAP api.bench ${IP.api},MAP connect.facebook.net ~NOTFOUND`, `--ignore-certificate-errors-spki-list=${spki}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1 });
  await ctx.addInitScript(() => {
    if (window.top !== window) return;
    window.__m = [];
    window.addEventListener('message', (e) => { const d = e.data; if (d && typeof d.type === 'string' && d.type.startsWith('khelo24:')) window.__m.push([d.type.slice(8) + (d.payload?.step ? ':' + d.payload.step : ''), Math.round(performance.now())]); });
  });
  const page = await ctx.newPage();
  sentLog = []; const errs = [], seen = []; page.on('requestfailed', (r) => seen.push(r.url() + ' ' + r.failure()?.errorText)); page.on('console', (m) => seen.push(m.text().slice(0, 160))); page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: PROFILES[prof].cpu });
  const out = { name, prof, label };
  try {
    await page.goto(`${SITE}/game/jet?utm_source=facebook&utm_medium=paid&utm_id=1`, { waitUntil: 'commit' });
    await page.waitForFunction(() => window.__m.some((x) => x[0] === 'step:ready'), null, { timeout: 45000 });
    out.ready = await page.evaluate(() => window.__m.find((x) => x[0] === 'step:ready')[1]);
    if (label === 'warm') {
      const box = page.viewportSize(); const x = box.width / 2, y = box.height * 0.7;
      await page.waitForTimeout(2500); await page.mouse.move(x, y); await page.mouse.down();
      for (let i = 0; i < 40; i++) { await page.mouse.move(x + 90 * Math.sin(i / 3), y - i * 2); await page.waitForTimeout(150); }
      await page.mouse.up(); await page.waitForTimeout(3000);
      out.fb = await page.evaluate(() => (window.fbq?.queue ?? []).map((a) => [...a].slice(0, 3)));
      console.log('pixel', name, JSON.stringify(out.fb));
      console.log('sent', name, sentLog.map((x) => x.join(' ')).join('\n     '));
      console.log('msgs', JSON.stringify(await page.evaluate(() => window.__m)));
    }
    out.msgs = await page.evaluate(() => window.__m.slice(0, 6));
    const t0 = await page.evaluate(() => performance.timeOrigin);
    const list = (f) => f.evaluate(() => [performance.timeOrigin, performance.getEntriesByType('resource').map((e) => [e.name.replace(/^https:\/\//, '').slice(0, 90), e.startTime, e.responseEnd, e.transferSize])]);
    const fr = page.frames().find((f) => f.url().includes('/games/jet/'));
    const conv = ([o, l]) => l.map(([n, s, e, z]) => [n, Math.round(o - t0 + s), Math.round(o - t0 + e), z]);
    out.top = conv(await list(page.mainFrame())); out.frame = fr ? conv(await list(fr)) : [];
  } catch (e) { out.error = String(e).slice(0, 200); }
  out.errs = errs; out.seen = seen.slice(0, 30);
  await browser.close();
  return out;
}

const names = Object.keys(VARIANTS);
for (const n of names) {
  const o = await run(n, 'typical', 'warm');
  console.log('warm', n, o.ready ?? o.error, JSON.stringify(o.msgs ?? ''), o.errs.join('|'));
  if (!o.ready) { console.log('requests', JSON.stringify(o.seen)); process.exit(1); }
}
for (const prof of Object.keys(PROFILES)) {
  shape(PROFILES[prof]);
  for (let r = 0; r < ROUNDS; r++) for (const n of names) {
    const o = await run(n, prof, r); rows.push(o);
    console.log(prof, r, n, o.ready ?? o.error, JSON.stringify(o.msgs ?? ''), o.errs.join('|'));
  }
}
shape(null);
const med = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
console.log('\n=== RESULT (ready ms: median / min / max / n) ===');
for (const prof of Object.keys(PROFILES)) for (const n of names) {
  const a = rows.filter((x) => x.prof === prof && x.name === n && x.ready).map((x) => x.ready);
  console.log(prof.padEnd(8), n.padEnd(30), med(a), Math.min(...a), Math.max(...a), a.length);
}
for (const n of ['Q PR179 + bunny', 'R PR179 + bunny + early preload']) {
  const x = rows.find((y) => y.prof === 'typical' && y.name === n && y.ready && y.label === 0);
  if (!x) continue;
  console.log(`\n--- waterfall typical ${n} ready ${x.ready}`);
  for (const [k, l] of [['top', x.top], ['game', x.frame]]) for (const e of l.filter((e) => e[1] < x.ready).slice(0, 60)) console.log(k, e.join(' '));
}
writeFileSync('/tmp/bench.json', JSON.stringify(rows));
process.exit(0);
