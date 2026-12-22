import { GAME_CONFIG } from '../game.config';
import { startGame } from '../../_kit/src/boot';
import { addStrings } from '../../_kit/src/i18n';
import { PartyScene } from '../../_kit/src/partyui';
import { PauseScene } from '../../_kit/src/scenes';
import { BoardScene } from './scenes/BoardScene';
import { BootScene } from './scenes/BootScene';
import { DuelScene } from './scenes/DuelScene';
import { VenueScene } from './scenes/VenueScene';

// 本游戏的文案（含剧情对白）单独放在 games/shaadi/i18n，不进共用的 content/i18n
addStrings(import.meta.glob('../i18n/*.json', { eager: true, import: 'default' }));

void startGame({
  ...GAME_CONFIG,
  backgroundColor: '#7a1f3d',
  scenes: [BootScene, VenueScene, BoardScene, DuelScene, PauseScene, PartyScene],
  resizable: ['Menu'],
});
