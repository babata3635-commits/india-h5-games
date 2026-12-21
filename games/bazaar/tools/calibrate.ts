/**
 * 校准每一关的难度码，写进 src/logic/calib.ts。
 *
 *   pnpm --filter @khelo/game-bazaar calibrate            全部 999 关（单进程，几分钟）
 *   pnpm --filter @khelo/game-bazaar calibrate 1 250      只算一段，结果存到 node_modules/.cache/bazaar-calib/（可以几段并行跑）
 *   pnpm --filter @khelo/game-bazaar calibrate merge      把各段合起来写 calib.ts
 *
 * 做法：同一套参数公式，不同的关摆出来 bot 的通过率能从 5% 到 100%。所以每关试几个“难度档”和“变体”
 * （换一个随机种子重摆、重发牌），让 bot 各打 40–160 局，挑通过率最接近目标（targetWin）的那个。
 * 这里用的 bot 种子和 sim 用的不一样，sim 是独立的验收。
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mixSeed } from '../../_kit/src/td';
import { botPlay } from '../src/logic/bot';
import {
  CALIB_H,
  CALIB_VARIANTS,
  CALIB_ZERO,
  MAX_STAGE,
  makeStage,
  targetWin,
} from '../src/logic/stage';

const here = dirname(fileURLToPath(import.meta.url));
const partDir = join(here, '../node_modules/.cache/bazaar-calib');
const outFile = join(here, '../src/logic/calib.ts');

function winRate(n: number, code: number, target: number) {
  const stage = makeStage(n, code);
  let win = 0;
  let plays = 0;
  const run = (to: number) => {
    for (; plays < to; plays++)
      if (botPlay(stage, mixSeed(n * 131 + 7, 50000 + plays)).state === 'won') win++;
  };
  run(40);
  if (Math.abs(win / plays - target) < 0.2) run(160);
  return win / plays;
}

function calibrate(n: number) {
  if (n <= 5) return { code: CALIB_ZERO, p: 1 };
  const target = targetWin(n);
  const tol = n <= 9 ? 0.05 : n % 10 === 0 ? 0.045 : 0.06;
  const inBand = (p: number) => (n <= 9 ? p >= target - tol : Math.abs(p - target) <= tol);
  // 在目标两侧来回走：太容易就难一档，太难就松一档；每次到同一档都换一个新变体
  let h = 0;
  const used = new Map<number, number>();
  let best = { code: CALIB_ZERO, p: -1, err: Infinity };
  for (let iter = 0; iter < 24; iter++) {
    const v = used.get(h) ?? 0;
    if (v >= CALIB_VARIANTS) break;
    used.set(h, v + 1);
    const code = (h + CALIB_H) * CALIB_VARIANTS + v;
    const p = winRate(n, code, target);
    const err = Math.abs(p - target);
    if (err < best.err) best = { code, p, err };
    if (inBand(p)) return { code, p };
    h = Math.max(-CALIB_H, Math.min(CALIB_H, h + (p > target ? 1 : -1)));
  }
  return { code: best.code, p: best.p };
}

function write(codes: number[]) {
  const lines: string[] = [];
  for (let i = 0; i < codes.length; i += 25)
    lines.push('  ' + codes.slice(i, i + 25).join(', ') + ',');
  writeFileSync(
    outFile,
    `/**
 * 每一关校准好的难度码（由 tools/calibrate.ts 生成，不要手改）。
 * 码 = (难度档 + ${CALIB_H}) × ${CALIB_VARIANTS} + 变体号；${CALIB_ZERO} 是“公式原值、变体 0”。
 * 改了 stage.ts / deal.ts / bot.ts 里影响生成或 bot 的东西之后要重跑：pnpm --filter @khelo/game-bazaar calibrate
 */
// prettier-ignore
export const CALIB: readonly number[] = [
${lines.join('\n')}
];
`,
  );
}

const args = process.argv.slice(2);
if (args[0] === 'merge') {
  const codes = Array<number>(MAX_STAGE).fill(CALIB_ZERO);
  for (const f of readdirSync(partDir)) {
    const part = JSON.parse(readFileSync(join(partDir, f), 'utf8')) as Record<string, number>;
    for (const [n, c] of Object.entries(part)) codes[Number(n) - 1] = c;
  }
  write(codes);
  console.log(`merged → ${outFile}`);
} else {
  const from = Number(args[0] ?? 1);
  const to = Number(args[1] ?? MAX_STAGE);
  const t0 = Date.now();
  const part: Record<string, number> = {};
  let off = 0;
  for (let n = from; n <= to; n++) {
    const r = calibrate(n);
    part[n] = r.code;
    const miss = Math.abs(r.p - targetWin(n)) > 0.1 && n > 9;
    if (miss) off++;
    if (miss || n % 50 === 0)
      console.log(
        `#${n} h=${Math.floor(r.code / CALIB_VARIANTS) - CALIB_H} v=${r.code % CALIB_VARIANTS} win=${r.p.toFixed(2)} target=${targetWin(n).toFixed(2)}${miss ? '  ← off target' : ''}`,
      );
  }
  if (args.length >= 2) {
    mkdirSync(partDir, { recursive: true });
    writeFileSync(join(partDir, `${from}-${to}.json`), JSON.stringify(part));
  } else {
    write(Array.from({ length: MAX_STAGE }, (_, i) => part[i + 1] ?? CALIB_ZERO));
  }
  console.log(`${from}-${to}: ${off} off target, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
