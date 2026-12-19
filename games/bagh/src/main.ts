import { GAME_CONFIG } from '../game.config';
import { startGame } from '../../_kit/src/boot';
import { PauseScene } from '../../_kit/src/scenes';
import { makeMenuScene, makeWorkshopScene } from '../../_kit/src/tdui';
import { DEF } from './def';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';

void startGame({
  ...GAME_CONFIG,
  backgroundColor: '#6aae50',
  scenes: [BootScene, makeMenuScene(DEF), makeWorkshopScene(DEF), GameScene, PauseScene],
  resizable: ['Menu', 'Workshop'],
});
