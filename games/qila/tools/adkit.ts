/**
 * pnpm --filter @khelo/game-qila adkit [到第几关=100] [每隔几关抽一关=3] [每关打几局=6] [血量倍数=1]
 * 「每局先送几个免费道具，用完看广告再拿」的演算（公用外壳见 games/_kit/tools/adkit.ts）。
 *
 * 发法两位数字：补给箱（+160 局内金币）、复活。
 * 机器人掉了第一颗心用第一个补给，只剩一颗心时再用后面的；输了有复活就复活。
 * 两种水平：ref = 现在调难度用的机器人；novice = 每 2 秒才操作一次的新手（估的）。
 * 机器人照常捡掉落道具、点陷阱、躲预警（botAct 自带）。
 * 升级进度用的是 ref 机器人不买道具一路打上来的存档（每关开打前的那一份）。
 */
import { mixSeed, newSave, type TdSave } from '../../_kit/src/td';
import { runAdkit, sample } from '../../_kit/tools/adkit';
import { Battle } from '../src/logic/battle';
import { botAct, botCampaign } from '../src/logic/bot';
import { HEARTS } from '../src/logic/defs';
import { makeStage, tune } from '../src/logic/stage';

const to = Number(process.argv[2]) || 100;
tune.hp = Number(process.argv[5]) || 1;
const DT = 0.25;

// 每关开打前的升级等级
const levelsAt: number[][] = [];
{
  let save: TdSave = newSave();
  for (let n = 1; n <= to; n++) {
    levelsAt[n] = [...save.levels];
    save = botCampaign(n, 40, save, n).save;
  }
}

runAdkit<number>({
  game: 'qila',
  note: `hp ${tune.hp}`,
  stages: sample(1, to, Number(process.argv[3]) || 3),
  band: (n) => (n <= 50 ? '001-050' : '051-100'),
  skills: { ref: 0, novice: 2 },
  kits: ['00', '10', '20', '30', '01', '11', '21', '31', '02', '32'],
  tries: Number(process.argv[4]) || 6,
  play(n, attempt, lag, [crates = 0, revives = 0]) {
    const b = new Battle(makeStage(n), {
      levels: levelsAt[n]!,
      seed: mixSeed(n, attempt),
      unlockStage: n,
    });
    const used = [0, 0];
    let next = 0;
    for (let t = 0; t < 600; t += DT) {
      if (b.state === 'lost' && used[1]! < revives) {
        used[1]!++;
        b.revive();
      }
      if (b.state !== 'play') break;
      if (used[0]! < crates && b.hearts < HEARTS && (used[0] === 0 || b.hearts <= 1)) {
        used[0]!++;
        b.crate();
      }
      if (t >= next) {
        botAct(b);
        next = t + lag;
      }
      b.step(DT);
    }
    return { won: b.state === 'won', used };
  },
});
