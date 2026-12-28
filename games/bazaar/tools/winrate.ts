/** pnpm --filter @khelo/game-bazaar exec vite-node tools/winrate.ts [从] [到] [步长]：每关机器人打 60 局的通过率 vs 目标（独立于校准用的种子）。 */
import { mixSeed } from '../../_kit/src/td';
import { botPlay } from '../src/logic/bot';
import { makeStage, targetWin } from '../src/logic/stage';
const from = Number(process.argv[2] ?? 1),
  to = Number(process.argv[3] ?? 100),
  step = Number(process.argv[4] ?? 1);
for (let n = from; n <= to; n += step) {
  const st = makeStage(n);
  let w = 0;
  const N = 60;
  for (let i = 0; i < N; i++) if (botPlay(st, mixSeed(n * 77, i)).state === 'won') w++;
  console.log(
    n,
    (w / N).toFixed(2),
    'target',
    targetWin(n).toFixed(2),
    (st.foes ?? []).map((f) => f.kind).join(','),
    st.villain?.id ?? '',
  );
}
