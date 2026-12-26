/**
 * pnpm exec vite-node tools/adkit.ts [每关打几局=40] [每关少给几步=0]      （在 games/match3 目录里）
 * 「每局先送几个免费道具，用完看广告再拿」的演算（公用外壳见 games/_kit/tools/adkit.ts）。
 *
 * 发法两位数字：+5 步（步数用完还没过关时用）、提示（要乱走一步时改成照提示走）。
 * 两种水平：ref = 定步数时用的机器人（每步都走提示给的那一步）；
 * novice = 三步里有一步看不出好棋、随手换一对的新手（估的）。90 关全打。
 */
import { runAdkit, sample } from '../../_kit/tools/adkit';
import { LEVELS } from '../src/levels';
import { Board, makeRng } from '../src/logic/board';

const EXTRA = 5;
/** 难度旋钮：第 11 关起每关少给几步 */
const FEWER = Number(process.argv[3]) || 0;

runAdkit<number>({
  game: 'match3',
  note: `moves -${FEWER}`,
  stages: sample(1, LEVELS.length, 1),
  band: (n) => (n <= 10 ? '01-10' : n % 10 === 0 ? 'x0 大关' : n % 10 === 5 ? 'x5 难关' : '其余'),
  skills: { ref: 0, novice: 0.33 },
  kits: ['00', '10', '20', '30', '03', '13', '06', '36'],
  tries: Number(process.argv[2]) || 40,
  play(n, attempt, sloppy, [extras = 0, hints = 0]) {
    const base = LEVELS[n - 1]!;
    const level = n > 10 ? { ...base, moves: base.moves - FEWER } : base;
    const b = new Board(level, makeRng(n * 7919 + attempt));
    const luck = makeRng(n * 104729 + attempt * 31);
    const used = [0, 0];
    for (let guard = 0; guard < 400 && !b.isWon(); guard++) {
      if (b.movesLeft <= 0) {
        if (used[0]! >= extras) break;
        used[0]!++;
        b.addMoves(EXTRA);
      }
      let mv = b.bestMove();
      if (luck() < sloppy) {
        if (used[1]! < hints) used[1]!++;
        else mv = b.findMove();
      }
      if (!mv || !b.swap(mv[0], mv[1])) break;
    }
    return { won: b.isWon(), used };
  },
});
