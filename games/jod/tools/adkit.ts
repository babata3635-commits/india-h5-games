/**
 * pnpm --filter @khelo/game-jod adkit [每隔几关抽一关=3] [每关打几局=6] [步数富余倍数=1]
 * 「每局先送几个免费道具，用完看广告再拿」的演算（公用外壳见 games/_kit/tools/adkit.ts）。
 *
 * 发法两位数字：甜点盒（+5 步，步数用完时用）、复活（卡死或步数用完时用）。
 * 两种水平：ref = 现在调难度用的机器人（会玩但不完美，6% 手滑）；novice = 手滑 18% 的新手（估的）。
 * 第三个参数是难度旋钮 tune.pad：小于 1 = 给的步数更紧。
 */
import { makeRng } from '../../_kit/src/td';
import { runAdkit, sample } from '../../_kit/tools/adkit';
import { Jod } from '../src/logic/board';
import { botTurn, newCooldowns } from '../src/logic/bot';
import { MAX_STAGE, makeStage, stageSeed, tune } from '../src/logic/stage';

const BOX_MOVES = 5;
tune.pad = Number(process.argv[4]) || 1;

runAdkit<number>({
  game: 'jod',
  note: `pad ${tune.pad}`,
  stages: sample(1, MAX_STAGE, Number(process.argv[2]) || 3),
  band: (n) => (n <= 25 ? '001-025' : n <= 50 ? '026-050' : n <= 75 ? '051-075' : '076-100'),
  skills: { ref: 0.06, novice: 0.18 },
  kits: ['00', '10', '20', '30', '01', '11', '21', '31', '02', '32'],
  tries: Number(process.argv[3]) || 6,
  play(n, attempt, slipRate, [boxes = 0, revives = 0]) {
    const g = new Jod(makeStage(n), stageSeed(n, attempt));
    const slip = makeRng(n * 31 + attempt).next;
    const used = [0, 0];
    const cd = newCooldowns();
    for (let guard = 0; guard < 5000; guard++) {
      if (g.state === 'play') {
        if (botTurn(g, slip, cd, false, slipRate) === null && g.state === 'play') break;
      } else if (g.state === 'out' && used[0]! < boxes) {
        used[0]!++;
        g.addMoves(BOX_MOVES);
      } else if ((g.state === 'out' || g.state === 'stuck') && used[1]! < revives) {
        used[1]!++;
        g.revive(BOX_MOVES);
      } else break;
    }
    return { won: g.state === 'won', used };
  },
});
