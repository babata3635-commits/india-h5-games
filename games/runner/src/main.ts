import { GAME_CONFIG } from '../game.config';
import { startGame } from '../../_kit/src/boot';
import { PauseScene } from '../../_kit/src/scenes';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { MenuScene } from './scenes/MenuScene';
import { ResultScene } from './scenes/ResultScene';

void startGame({
  ...GAME_CONFIG,
  backgroundColor: '#1d2b53',
  scenes: [BootScene, MenuScene, GameScene, PauseScene, ResultScene],
  resizable: ['Menu', 'Result'],
});
