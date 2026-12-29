// node render.cjs in.svg out.png（SCALE=2 出高画质档的 2 倍图）
const { chromium } = require('playwright'); const fs = require('fs');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 720, height: 1560 }, deviceScaleFactor: Number(process.env.SCALE || 1) });
  for (let i = 2; i < process.argv.length; i += 2) {
    await p.setContent(`<style>html,body{margin:0}svg{display:block}</style>${fs.readFileSync(process.argv[i], 'utf8')}`);
    await p.screenshot({ path: process.argv[i + 1] }); }
  await b.close(); })();
