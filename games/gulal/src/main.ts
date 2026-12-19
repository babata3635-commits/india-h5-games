import { GAME_CONFIG } from '../game.config';
import { startGame } from '../../_kit/src/boot';
import { PauseScene } from '../../_kit/src/scenes';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { MenuScene } from './scenes/MenuScene';

void startGame({
  ...GAME_CONFIG,
  backgroundColor: '#7fd1f2',
  scenes: [BootScene, MenuScene, GameScene, PauseScene],
  resizable: ['Menu'],
});
