import { GAME_CONFIG } from '../game.config';
import { startGame } from '../../_kit/src/boot';
import { PauseScene } from '../../_kit/src/scenes';
import { BootScene } from './scenes/BootScene';
import { PlayScene } from './scenes/PlayScene';

void startGame({
  ...GAME_CONFIG,
  backgroundColor: '#1d2b53',
  scenes: [BootScene, PlayScene, PauseScene],
});
