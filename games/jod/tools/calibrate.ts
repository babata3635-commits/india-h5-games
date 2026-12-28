/**
 * pnpm --filter @khelo/game-jod exec vite-node tools/calibrate.ts
 * 让 bot 把 1–100 关各打 PAR_TRIES 局，量出“至少要给多少步才过得去”的各个分位数，写进 src/logic/par.ts。
 * 改了棋盘规则、关卡生成或 bot 之后都要重跑一次（test 里有一条会发现表过期）。
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { botPar } from '../src/logic/bot';
import { PAR_Q, PAR_TRIES } from '../src/logic/par';
import { MAX_STAGE } from '../src/logic/stage';

const rows: string[] = [];
for (let n = 1; n <= MAX_STAGE; n++)
  rows.push(`  ${n}: [${botPar(n, PAR_Q, PAR_TRIES).join(', ')}],`);
const out = `/** 由 tools/calibrate.ts 生成，不要手改。 */
export const PAR_Q = [${PAR_Q.join(', ')}] as const;
export const PAR_TRIES = ${PAR_TRIES};
/** 每关：bot 打 PAR_TRIES 局，“至少要给的步数”在 PAR_Q 各分位上的值。 */
export const PAR: Record<number, readonly number[]> = {
${rows.join('\n')}
};
`;
writeFileSync(fileURLToPath(new URL('../src/logic/par.ts', import.meta.url)), out);
console.log(`par.ts: ${rows.length} stages`);
