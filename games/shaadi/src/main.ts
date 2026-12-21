import { GAME_CONFIG } from '../game.config';
import { startGame } from '../../_kit/src/boot';
import { PartyScene } from '../../_kit/src/partyui';
import { PauseScene } from '../../_kit/src/scenes';
import { BoardScene } from './scenes/BoardScene';
import { BootScene } from './scenes/BootScene';
import { DuelScene } from './scenes/DuelScene';
import { VenueScene } from './scenes/VenueScene';

void startGame({
  ...GAME_CONFIG,
  backgroundColor: '#7a1f3d',
  scenes: [BootScene, VenueScene, BoardScene, DuelScene, PauseScene, PartyScene],
  resizable: ['Menu'],
});
