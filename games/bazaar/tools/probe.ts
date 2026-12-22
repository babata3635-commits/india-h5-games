/** pnpm vite-node tools/probe.ts [from] [to] [step] [plays]：每关让 bot 打很多次，看真实通过率。 */
import { botPlay } from '../src/logic/bot';
import { makeStage, stageParams } from '../src/logic/stage';

const [from = 1, to = 999, step = 7, plays = 40] = process.argv.slice(2).map(Number);
for (let n = from; n <= to; n += step) {
  const s = makeStage(n);
  const p = stageParams(n, undefined, 0);
  let win = 0;
  for (let i = 0; i < plays; i++) if (botPlay(s, 9000 + i * 31 + n).state === 'won') win++;
  console.log(
    `${String(n).padStart(4)} ${s.template.padEnd(10)} N=${String(s.tiles.length).padStart(3)} K=${String(s.kinds.length).padStart(2)} L=${s.layers} cap=${p.cap} open=${p.open.toFixed(2)} hid=${p.hidden.toFixed(2)} bk=${s.baskets} peak=${s.maxTray} win=${(win / plays).toFixed(2)}`,
  );
}
