import { GAME_CONFIG } from '../game.config';
import { startGame } from '../../_kit/src/boot';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';

// 占位入口：正式版会接上菜单、暂停、好友对战等场景
void startGame({
  ...GAME_CONFIG,
  backgroundColor: '#e8743b',
  scenes: [BootScene, GameScene],
});
