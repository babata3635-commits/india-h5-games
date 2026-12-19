import { GAME_CONFIG } from '../game.config';
import { startGame } from '../../_kit/src/boot';
import { PauseScene } from '../../_kit/src/scenes';
import { PartyScene, registerParty } from '../../_kit/src/partyui';
import { addBackground } from './scenes/art';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { MenuScene } from './scenes/MenuScene';

registerParty({
  gameId: GAME_CONFIG.gameId,
  menu: 'Menu',
  play: 'Game',
  background: (scene) => addBackground(scene, 'bg_rangoli'),
});

void startGame({
  ...GAME_CONFIG,
  backgroundColor: '#4a1d4f',
  scenes: [BootScene, MenuScene, GameScene, PauseScene, PartyScene],
  resizable: ['Menu'],
});
