import { GAME_CONFIG } from '../game.config';
import type { TdGameDef } from '../../_kit/src/tdui';
import { CH2 } from './chapter2';
import { ENDLESS_FROM } from './logic/stage';
import { MAX_LEVEL, UNLOCK, PLANTS } from './logic/defs';

export const DEF: TdGameDef = {
  gameId: GAME_CONFIG.gameId,
  atlas: 'bagh',
  bg: 'bg_bagh',
  title: ['Bagh', 'Bachao'],
  ns: 'bagh',
  units: PLANTS,
  unlock: UNLOCK,
  maxLevel: MAX_LEVEL,
  frame: (unit, level) => `p_${unit}_${level}`,
  endlessFrom: ENDLESS_FROM,
  party: true,
  chapter2: CH2,
};
