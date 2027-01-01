// 截图：手机广告落地页从加载到第一局真的打完；电脑。只在本分支用，不合并。
import { chromium, devices } from '@playwright/test';
const out = '/tmp/shots/';
const names = ['Rohit', 'Asha', 'Gurpreet_king', 'Priya', 'Imran', 'Sunita', 'Vikram', 'Neha', 'Arjun', 'Kavya'];
const board = (me, players = 24) => ({
  game: 'jet', by: 'score', players, updatedAt: Date.now(), me,
  top: names.map((name, i) => ({ rank: i + 1, playerId: null, name, avatar: ['🐯', '🦚', '🐘', '🌸', '🏏', '🪔', '🚀', '🌙', '⚡', '🍀'][i], level: 10 - i, value: 48210 - i * 3170, at: 1, isMe: me.rank === i + 1 })),
});
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const AD = 'http://localhost:4173/game/jet?utm_source=facebook&utm_medium=paid&utm_id=1&fbclid=shot';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function open(opts, lang, me, players) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript((l) => localStorage.setItem('k24_lang', l), lang);
  const page = await ctx.newPage();
  const asked = [];
  page.on('request', (r) => { const p = new URL(r.url()).pathname; if (/\/v1\/(records|play)/.test(p)) { asked.push(p); console.log('req', p); } });
  await page.route('**/v1/records/jet', (r) => r.fulfill({ headers: CORS, json: board(me, players) }));
  return { page, asked, ctx };
}
const small = { ...devices['Pixel 7'], viewport: { width: 360, height: 740 } };
for (const [lang, me, tag, players] of [
  ['hl', { rank: null, value: 1240, registered: false }, 'guest', 24],
  ['en', { rank: 8, value: 26020, registered: true }, 'rank', 24],
  ['hi', { rank: null, value: 1240, registered: false }, 'hindi', 24],
  ['hl', { rank: 2, value: 640, registered: true }, 'few', 6],
]) {
  const { page, asked, ctx } = await open(small, lang, me, players);
  await page.goto(AD, { waitUntil: 'commit' });
  await page.locator('#k24-stage').waitFor();
  if (tag === 'guest') await page.screenshot({ path: out + 'm-loading.jpg', type: 'jpeg', quality: 72 });
  const t = Date.now();
  await page.waitForFunction(() => document.querySelector('[data-testid=game-frame]')?.contentWindow?.__game?.scene.isActive('Game'), null, { timeout: 60000 });
  console.log(tag, 'in game after', Date.now() - t, 'records before first round', asked.filter((x) => x.includes('records')).length);
  if (tag === 'guest') { await page.waitForTimeout(1500); await page.screenshot({ path: out + 'm-playing.jpg', type: 'jpeg', quality: 72 }); }
  if (tag === 'guest') {
    // 动手开打：按住不动，等被撞落
    const b = await page.getByTestId('game-frame').boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height * 0.7); await page.mouse.down();
    for (let i = 0; i < 40; i++) { await page.mouse.move(b.x + b.width / 2 + Math.sin(i / 3) * b.width * 0.3, b.y + b.height * 0.7); await page.waitForTimeout(100); }
    await page.mouse.up();
    // 复活次数用完的状态：被撞落后直接出结算
    await page.frames().find((f) => f.url().includes('/games/jet/')).evaluate(() => { window.__game.scene.getScene('Game').revives = 9; });
  }
  try {
    // 真的打完一局：不操作，等飞机被撞落；拒绝复活
    await page.getByTestId('record-peek').locator('visible=true').waitFor({ timeout: tag === 'guest' ? 120000 : 1 });
    console.log(tag, 'real round ended, peek shown', JSON.stringify(asked));
  } catch {
    console.log(tag, 'using event', JSON.stringify(asked));
    if (tag === 'guest') await page.screenshot({ path: out + 'm-noend.jpg', type: 'jpeg', quality: 72 });
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('k24:play-end', { detail: { gameId: 'jet', best: { score: 1, level: 1, newBest: false }, leveledUp: false } })));
    await page.getByTestId('record-peek').locator('visible=true').waitFor();
  }
  await page.waitForTimeout(4500);
  await page.screenshot({ path: out + `m-${tag}-peek.jpg`, type: 'jpeg', quality: 72 });
  if (tag !== 'few') { await page.getByTestId('record-peek').locator('visible=true').click(); await page.getByTestId('rb-row').first().waitFor(); await page.waitForTimeout(800); await page.screenshot({ path: out + `m-${tag}-board.jpg`, type: 'jpeg', quality: 72 }); await page.getByTestId('rb-close').click(); }
  if (tag === 'rank') { await page.getByTestId('exit-fullscreen').click(); await page.waitForTimeout(5000); await page.screenshot({ path: out + 'm-windowed.jpg', type: 'jpeg', quality: 72 }); }
  await ctx.close();
}
const d = await open({ viewport: { width: 1366, height: 800 } }, 'en', { rank: 8, value: 26020, registered: true }, 24);
await d.page.goto(AD);
await d.page.waitForFunction(() => document.querySelector('[data-testid=game-frame]')?.contentWindow?.__game?.scene.isActive('Game'), null, { timeout: 60000 });
await d.page.evaluate(() => window.dispatchEvent(new CustomEvent('k24:play-end', { detail: { gameId: 'jet', best: { score: 1, level: 1, newBest: false }, leveledUp: false } })));
await d.page.getByTestId('record-peek').locator('visible=true').waitFor();
await d.page.waitForTimeout(1000);
await d.page.screenshot({ path: out + 'd-full.jpg', type: 'jpeg', quality: 72 });
await d.page.getByTestId('exit-fullscreen').click();
await d.page.getByTestId('record-board').scrollIntoViewIfNeeded();
await d.page.waitForTimeout(1000);
await d.page.screenshot({ path: out + 'd-below.jpg', type: 'jpeg', quality: 72, fullPage: false });
await browser.close();
import('node:fs').then(({ readdirSync, readFileSync }) => { for (const f of readdirSync(out)) { const b = readFileSync(out + f).toString('base64'); for (let i = 0; i < b.length; i += 4000) console.log('IMG', f, b.slice(i, i + 4000)); } });
