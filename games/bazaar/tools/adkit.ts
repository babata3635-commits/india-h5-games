/**
 * pnpm --filter @khelo/game-bazaar adkit [每隔几关抽一关=7] [每关打几局=6] [难度档整体偏移=0]
 * 「每局先送几个免费道具，用完看广告再拿」的演算（公用外壳见 games/_kit/tools/adkit.ts）。
 *
 * 发法四位数字：吸铁石、洗牌、推车、复活。
 * 用法照一般玩家的习惯：货槽只剩两格时先用吸铁石凑一组；只剩一格时把牌挪上推车，再不行就洗牌；输了有复活就复活。
 * 两种水平：ref = 现在调难度用的机器人（3% 手滑）；novice = 十次里一次乱点、更凭感觉的新手（估的）。
 * 每 10 关一个大关（boss），单独一栏。
 */
import { makeRng } from '../../_kit/src/td';
import { runAdkit, sample } from '../../_kit/tools/adkit';
import { Bazaar } from '../src/logic/board';
import { TRAY_CAP } from '../src/logic/geo';
import { SKILL, botMove, type BotSkill } from '../src/logic/bot';
import { MAX_STAGE, makeStage, stageSeed, tune } from '../src/logic/stage';

/** 难度旋钮：+1 = 每关都难一档 */
tune.ease = Number(process.argv[4]) || 0;

runAdkit<BotSkill>({
  game: 'bazaar',
  note: `ease ${tune.ease}`,
  stages: sample(1, MAX_STAGE, Number(process.argv[2]) || 7),
  band: (n) => (n % 10 === 0 ? 'boss' : n <= 100 ? '001-100' : n <= 400 ? '101-400' : '401-999'),
  skills: { ref: SKILL, novice: { slip: 0.1, noise: 20 } },
  kits: ['0000', '1000', '0100', '0010', '1110', '0001', '1111', '2221', '3331', '1112', '5332'],
  tries: Number(process.argv[3]) || 6,
  play(n, attempt, skill, [magnet = 0, shuffle = 0, out = 0, revive = 0]) {
    const stage = makeStage(n);
    const seed = stageSeed(n, attempt);
    const g = new Bazaar(stage, { seed });
    const rng = makeRng(seed ^ 0xb07);
    const used = [0, 0, 0, 0];
    for (let guard = stage.tiles.length * 4 + 60; guard > 0; guard--) {
      if (g.state === 'lost') {
        if (used[3]! >= revive || !g.canRevive()) break;
        used[3]!++;
        g.revive();
        continue;
      }
      if (g.state !== 'play') break;
      const t = g.tray.length;
      if (t >= TRAY_CAP - 2 && used[0]! < magnet && g.canMagnet()) {
        used[0]!++;
        g.magnet();
        continue;
      }
      if (t >= TRAY_CAP - 1) {
        if (used[2]! < out && g.canMoveOut()) {
          used[2]!++;
          g.moveOut();
          continue;
        }
        if (used[1]! < shuffle && g.canShuffle()) {
          used[1]!++;
          g.shuffle();
          continue;
        }
      }
      const id = botMove(g, rng, skill);
      if (id < 0) break;
      g.take(id);
    }
    return { won: g.state === 'won', used };
  },
});
