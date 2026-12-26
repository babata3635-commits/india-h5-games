/**
 * node tools/run.mjs tools/adkit.ts [每关打几局=60]      （在 games/chakka 目录里）
 * 「每局先送几个免费道具，用完看广告再拿」的演算（公用外壳见 games/_kit/tools/adkit.ts）。
 *
 * 发法三位数字：重投（出局的那一球撤回重来）、复活（全部出局后多 1 个门）、读球（接下来 6 球显示球型落点，开局就用）。
 * 三种水平：mid = 定目标分时用的中等机器人；rookie = 新手；pro = 高手。60 关全打，击球手按每关预期的升级等级。
 */
import { runAdkit, sample } from '../../_kit/tools/adkit';
import { LEVELS } from '../src/levels';
import {
  BOTS,
  Match,
  botShot,
  expectedUpgrade,
  hashSeed,
  makeRng,
  simBatter,
  type BotProfile,
} from '../src/logic';

runAdkit<BotProfile>({
  game: 'chakka',
  stages: sample(1, LEVELS.length, 1),
  band: (n) => (LEVELS[n - 1]!.boss ? 'boss' : n <= 20 ? '01-20' : n <= 40 ? '21-40' : '41-60'),
  skills: { mid: BOTS.mid, rookie: BOTS.rookie, pro: BOTS.pro },
  kits: ['000', '100', '200', '010', '110', '210', '020', '001', '002', '111', '221', '322'],
  tries: Number(process.argv.at(-1)) || 60,
  play(n, attempt, bot, [rebowls = 0, revives = 0, hints = 0]) {
    const level = LEVELS[n - 1]!;
    const seed = hashSeed(5000 + n, level.id, attempt);
    const m = new Match({ mode: 'career', level, batter: simBatter(expectedUpgrade(n)), seed });
    const rng = makeRng(hashSeed(seed, 0xb07));
    const used = [0, 0, 0];
    for (let guard = 0; guard < 2000; guard++) {
      if (m.status === 'all_out') {
        // 先撤回出局的那一球，不行再买一个门
        if (used[0]! < rebowls && m.canRebowl() && m.rebowl()) used[0]!++;
        else if (used[1]! < revives && m.canRevive() && m.revive()) used[1]!++;
        else break;
      }
      if (m.status !== 'playing') break;
      if (used[2]! < hints && m.hintBalls === 0) {
        used[2]!++;
        m.useHint();
      }
      const d = m.nextDelivery();
      const play = m.playShot(botShot(d, m.fielders, m.revealed, bot, rng));
      m.commit(play.options.length > 1 && play.options[1]!.risk <= bot.pushRisk ? 1 : 0);
    }
    return { won: m.runs >= level.target, used };
  },
});
