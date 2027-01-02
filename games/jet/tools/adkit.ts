/**
 * pnpm --filter @khelo/game-jet adkit [每隔几关抽一关=10] [每关打几局=4] [血量倍数=1] [弹量倍数=1]
 * 「每局先送几个免费道具，用完看广告再拿」的演算（公用外壳见 games/_kit/tools/adkit.ts）。
 *
 * 开局手里有 FREE_BOMBS 个炸弹。发法两位数字：看视频拿的烟花箱（每箱 CRATE_GIVES.ad 个清屏炸弹；只剩一格血、炸弹又用完时开一箱）、复活（满血、清屏、3 秒无敌）。
 * 两种水平：ref = 现在调难度用的机器人；novice = 反应慢一倍、更容易走神和看漏子弹的新手（估的）。
 */
import { runAdkit, sample } from '../../_kit/tools/adkit';
import { Bot, type BotOpts } from '../src/logic/bot';
import { MAX_STAGE, makeStage, tune } from '../src/logic/stage';
import { CRATE_GIVES, DT, World } from '../src/logic/world';

tune.hp = Number(process.argv[4]) || 1;
tune.bullets = Number(process.argv[5]) || 1;

runAdkit<BotOpts>({
  game: 'jet',
  note: `hp ${tune.hp} bullets ${tune.bullets}`,
  stages: sample(1, MAX_STAGE, Number(process.argv[2]) || 10),
  band: (n) => (n <= 100 ? '001-100' : n <= 300 ? '101-300' : n <= 600 ? '301-600' : '601-999'),
  skills: { ref: {}, novice: { react: 0.4, lapse: 0.08, blind: 0.1 } },
  kits: ['00', '10', '20', '30', '01', '11', '31', '02', '32'],
  tries: Number(process.argv[3]) || 4,
  play(n, attempt, opts, [crates = 0, revives = 0]) {
    const w = new World(makeStage(n));
    const bot = new Bot(n * 131 + attempt, opts);
    const used = [0, 0];
    let panic = 0;
    for (let ticks = 0; ticks < 300 / DT; ticks++) {
      if (w.state === 'lost' && used[1]! < revives) {
        used[1]!++;
        w.revive();
      }
      if (w.state !== 'play') break;
      // 只剩一格血时慌了：有炸弹就放（没有就先开一箱），每 6 秒最多一次
      if (w.player.hp <= 1 && w.time >= panic) {
        if (w.bombs === 0 && used[0]! < crates) {
          used[0]!++;
          w.addBombs(CRATE_GIVES.ad);
        }
        if (w.useBomb()) panic = w.time + 6;
      }
      w.step(bot.think(w));
    }
    return { won: w.state === 'won', used };
  },
});
