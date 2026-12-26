/**
 * pnpm --filter @khelo/game-kancha adkit [每隔几关抽一关=5] [每关打几局=4] [血量倍数=1]
 * 「每局先送几个免费道具，用完看广告再拿」的演算（公用外壳见 games/_kit/tools/adkit.ts）。
 *
 * 发法两位数字：弹珠罐（本关 +5 颗弹珠，砖压到离发射线只剩 1 行时用）、复活（输了清掉最下面几行接着打）。
 * 两种水平：ref = 现在调难度用的机器人；novice = 只试 6 个角度、手抖大 4 倍的新手（估的）。
 * 第三个参数是难度旋钮 tune.hp：大于 1 = 砖更厚。
 */
import { makeRng } from '../../_kit/src/td';
import { runAdkit, sample } from '../../_kit/tools/adkit';
import { botAngle } from '../src/logic/bot';
import { COLS, Field, ROWS } from '../src/logic/field';
import { MAX_STAGE, makeStage, tune } from '../src/logic/stage';

const JAR_BALLS = 5;
tune.hp = Number(process.argv[4]) || 1;

/** 最下面一块砖离发射线还有几行 */
function gap(f: Field) {
  for (let r = ROWS - 1; r >= 0; r--)
    for (let c = 0; c < COLS; c++) {
      const b = f.grid[r]![c];
      if (b && (b.kind === 'brick' || b.kind === 'bomb')) return ROWS - 1 - r;
    }
  return ROWS;
}

runAdkit<{ angles: number; shake: number }>({
  game: 'kancha',
  note: `hp ${tune.hp}`,
  stages: sample(1, MAX_STAGE, Number(process.argv[2]) || 5),
  band: (n) => (n <= 100 ? '001-100' : n <= 300 ? '101-300' : n <= 600 ? '301-600' : '601-999'),
  skills: { ref: { angles: 14, shake: 1 }, novice: { angles: 6, shake: 4 } },
  kits: ['00', '10', '20', '30', '01', '11', '21', '31', '02', '32'],
  tries: Number(process.argv[3]) || 4,
  play(n, attempt, skill, [jars = 0, revives = 0]) {
    const f = new Field(makeStage(n));
    const raw = makeRng(n * 131 + attempt).next;
    const noise = () => 0.5 + (raw() - 0.5) * skill.shake;
    const used = [0, 0];
    for (let guard = 0; guard < 400; guard++) {
      if (f.state === 'aim') {
        if (f.turn >= 80) break;
        if (used[0]! < jars && gap(f) <= 1) {
          used[0]!++;
          f.addBalls(JAR_BALLS);
        }
        f.runTurn(botAngle(f, noise, skill.angles));
      } else if (f.state === 'lost' && used[1]! < revives) {
        used[1]!++;
        f.revive();
      } else break;
    }
    return { won: f.state === 'won', used };
  },
});
