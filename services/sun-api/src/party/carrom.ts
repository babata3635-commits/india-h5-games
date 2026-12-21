/**
 * Carrom Adda 好友对战的服务端规则：物理和判定都在服务器上跑（和游戏用同一份 logic/），
 * 客户端只发出杆参数，收到结果后按同一杆在本地重放动画，最后以服务器给的局面为准。
 */
import { chooseShot } from '../../../../games/carrom/src/logic/ai';
import {
  advance,
  createMatch,
  fixShot,
  placeStriker,
  shoot,
  type MatchState,
} from '../../../../games/carrom/src/logic/rules';
import type { TurnRules } from './games';

/** 停稳后客户端还要播结算（进洞、罚子、换人）的时间 */
const SETTLE_MS = 700;
/** 一杆最多跑这么多步（physics 里 MAX_STEPS 也是 15 秒） */
const MAX_STEPS = 15 * 120;

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export const carromRules: TurnRules<MatchState> = {
  create: (seed, { tokens, first }) =>
    createMatch({
      mode: tokens === 4 ? 'classic' : 'quick',
      seed,
      seats: [{ kind: 'human' }, { kind: 'human' }],
      first: first === 1 ? 1 : 0,
    }),
  turn: (s) => s.turn,
  over: (s) => s.phase === 'over',
  play(s, mv) {
    if (s.phase !== 'aim' || !mv || typeof mv !== 'object') return null;
    const m = mv as Record<string, unknown>;
    const x = num(m.x);
    const angle = num(m.angle);
    const power = num(m.power);
    if (x === null || angle === null || power === null) return null;
    const px = placeStriker(s, x);
    const shot = fixShot(s, { x: px, angle, power });
    shoot(s, shot, false);
    let steps = 0;
    while ((s.phase as string) === 'moving' && steps < MAX_STEPS + 10) {
      advance(s, 1, true);
      steps++;
    }
    s.undo = null;
    return { mv: shot, ms: Math.round((steps * 1000) / 120) + SETTLE_MS };
  },
  bot(s) {
    return chooseShot(s, 'normal', { maxMs: 250, seed: s.shotNo }).shot;
  },
  results(s) {
    const w = s.winner ?? (s.players[0].bag.length >= s.players[1].bag.length ? 0 : 1);
    return [0, 1].map((seat) => ({
      seat,
      score: s.players[seat as 0 | 1].bag.length,
      place: seat === w ? 1 : 2,
    }));
  },
};
