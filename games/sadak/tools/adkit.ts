/**
 * pnpm --filter @khelo/game-sadak adkit [每隔几关抽一关=10] [每关打几局=4] [对手极速加成=0] [车流密度倍数=1]
 * 「每局先送几个免费道具，用完看广告再拿」的演算（公用外壳见 games/_kit/tools/adkit.ts）。
 *
 * 发法两位数字：护盾（挡一次撞车，开局就带上）、氮气（加满 3 格，氮气用完时补）。
 * 闯关模式没有复活（复活只在无尽模式时间到时用），所以这里不算。
 * 两种水平：ref = 现在调难度用的机器人；novice = 反应慢、手抖大、更容易走神的新手（估的）。
 */
import { runAdkit, sample } from '../../_kit/tools/adkit';
import { Bot, type BotOpts } from '../src/logic/bot';
import { DT, MAX_CHARGES, Race } from '../src/logic/race';
import { MAX_STAGE, makeStage, tune } from '../src/logic/stage';

tune.rival = Number(process.argv[4]) || 0;
tune.traffic = Number(process.argv[5]) || 1;

runAdkit<BotOpts>({
  game: 'sadak',
  note: `rival ${tune.rival} traffic ${tune.traffic}`,
  stages: sample(1, MAX_STAGE, Number(process.argv[2]) || 10),
  band: (n) => (n <= 100 ? '001-100' : n <= 300 ? '101-300' : n <= 600 ? '301-600' : '601-999'),
  skills: { ref: {}, novice: { react: 0.45, lapse: 0.1, noise: 0.5 } },
  kits: ['00', '10', '20', '01', '11', '21', '13', '23'],
  tries: Number(process.argv[3]) || 4,
  play(n, attempt, opts, [shields = 0, nitros = 0]) {
    const r = new Race(makeStage(n));
    const bot = new Bot(n * 131 + attempt, opts);
    const used = [shields, 0];
    r.addShield(shields);
    for (let ticks = 0; ticks < 400 / DT && r.state !== 'finished'; ticks++) {
      if (r.nitro < 1 && used[1]! < nitros) {
        used[1]!++;
        r.addNitro(MAX_CHARGES);
      }
      r.step(bot.think(r));
      if (r.hopeless) break;
    }
    return { won: !!r.result?.cleared, used };
  },
});
