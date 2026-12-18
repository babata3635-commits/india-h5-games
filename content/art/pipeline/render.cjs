const {chromium}=require('playwright');const fs=require('fs');const path=require('path');
const [src,dst,font]=process.argv.slice(2);
(async()=>{const b=await chromium.launch();const p=await b.newPage({deviceScaleFactor:1});
const items=JSON.parse(fs.readFileSync(path.join(src,'manifest.json')));
const ff=fs.readFileSync(font).toString('base64');
for(const it of items){const s=fs.readFileSync(path.join(src,it.pack,it.name+'.svg'),'utf8');
await p.setViewportSize({width:it.w,height:it.h});
await p.setContent(`<style>@font-face{font-family:'Baloo 2';src:url(data:font/woff2;base64,${ff})}html,body{margin:0;background:transparent}svg{display:block}</style>${s}`);
await p.evaluate(async()=>{await document.fonts.load('800 100px "Baloo 2"');});
fs.mkdirSync(path.join(dst,it.pack),{recursive:true});
await p.screenshot({path:path.join(dst,it.pack,it.name+'.png'),omitBackground:true,clip:{x:0,y:0,width:it.w,height:it.h}});}
await b.close();console.log('rendered',items.length)})();
