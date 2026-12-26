/**
 * pnpm --filter @khelo/game-bhoot adkit [每关打几局=4] [血量倍数=1] [啃墙倍数=1]
 * 「每局先送几个免费道具，用完看广告再拿」的演算（公用外壳见 games/_kit/tools/adkit.ts）。
 *
 * 发法三位数字：补给箱（鞭炮串 ×2、冰冻 ×1、双倍火力 ×1；墙掉到一半以下时开）、
 * 护墙（护墙 ×2；墙掉到 35% 以下时开）、复活（墙修到 60%、清掉近处小鬼）。
 * 工坊用每关的标准等级（parLoadout）。30 关全打。
 * 两种水平：ref = 现在调难度用的机器人；novice = 手慢、容易走神、选卡一半靠蒙的新手（估的）。
 */
import { mixSeed } from '../../_kit/src/td';
import { runAdkit, sample } from '../../_kit/tools/adkit';
import { Bot, type BotOpts } from '../src/logic/bot';
import { parLoadout } from '../src/logic/karkhana';
import { MAX_STAGE, makeStage, tune } from '../src/logic/stage';
import { DT, SUN_PACKS, World } from '../src/logic/world';

tune.hp = Number(process.argv[3]) || 1;
tune.atk = Number(process.argv[4]) || 1;

runAdkit<BotOpts>({
  game: 'bhoot',
  note: `hp ${tune.hp} atk ${tune.atk}`,
  stages: sample(1, MAX_STAGE, 1),
  band: (n) => (n % 6 === 0 ? 'boss' : n <= 12 ? '01-12' : '13-30'),
  skills: { ref: {}, novice: { speed: 420, lapse: 0.1, skill: 0.5 } },
  kits: ['000', '100', '010', '110', '001', '111', '331', '002', '332'],
  tries: Number(process.argv[2]) || 4,
  play(n, attempt, opts, [crates = 0, shields = 0, revives = 0]) {
    const w = new World(makeStage(n), { loadout: parLoadout(n), cardSeed: mixSeed(n, attempt) });
    const bot = new Bot(n * 131 + attempt, opts);
    const used = [0, 0, 0];
    for (let ticks = 0; ticks < 720 / DT;) {
      if (w.state === 'lost' && used[2]! < revives) {
        used[2]!++;
        w.revive();
      }
      if (w.state === 'pick') bot.pick(w);
      else if (w.state === 'play') {
        const f = w.wall / w.wallMax;
        if (f < 0.5 && used[0]! < crates && f < 0.5 - used[0]! * 0.12) {
          used[0]!++;
          w.addPack(SUN_PACKS.extra_moves);
        }
        if (f < 0.35 && used[1]! < shields && f < 0.35 - used[1]! * 0.1) {
          used[1]!++;
          w.addPack(SUN_PACKS.shield);
        }
        w.step(bot.think(w));
        ticks++;
      } else break;
    }
    return { won: w.state === 'won', used };
  },
});
