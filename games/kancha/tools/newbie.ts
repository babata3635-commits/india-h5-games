/**
 * pnpm --filter @khelo/game-kancha exec vite-node tools/newbie.ts [到第几关=8] [每关几局=300]
 * 新手模型，看头几关会不会输：random = 完全乱打；casual = 会挑大方向、不会精瞄；aimed = 朝随机一块砖直接瞄（手抖 ±0.15 弧度，不会用反弹）。
 */
import { Field, ROWS, isTarget } from '../src/logic/field';
import { botAngle } from '../src/logic/bot';
import { makeStage } from '../src/logic/stage';
import { makeRng } from '../../_kit/src/td';

const upTo = Number(process.argv[2] ?? 8);
const N = Number(process.argv[3] ?? 300);
function run(n: number, seed: number, mode: 'random' | 'aimed' | 'casual') {
  const rnd = makeRng(seed * 7919 + n).next;
  const f = new Field(makeStage(n));
  while (f.state === 'aim' && f.turn < 80) {
    let ang = Math.PI / 2 + (rnd() * 2 - 1) * 1.0;
    if (mode === 'aimed') {
      const ts: { r: number; c: number }[] = [];
      f.grid.forEach((row, r) => row.forEach((b, c) => isTarget(b) && ts.push({ r, c })));
      const b = ts[Math.floor(rnd() * ts.length)];
      if (b) ang = Math.atan2(ROWS - (b.r + 0.5), b.c + 0.5 - f.launchX) + (rnd() - 0.5) * 0.3;
    }
    // casual：只会在 4 个大方向里挑一个看着最好的，手还抖
    if (mode === 'casual') ang = botAngle(f, rnd, 4) + (rnd() - 0.5) * 0.3;
    f.runTurn(ang);
  }
  return f;
}
for (const mode of ['random', 'aimed', 'casual'] as const)
  for (let n = 1; n <= upTo; n++) {
    let w = 0;
    let T = 0;
    for (let i = 0; i < N; i++) {
      const f = run(n, i + 1, mode);
      if (f.state === 'won') w++;
      T += f.turn;
    }
    console.log(
      mode.padEnd(7),
      String(n).padStart(3),
      `${((w / N) * 100).toFixed(0)}%`.padStart(5),
      'turns',
      (T / N).toFixed(1),
    );
  }
