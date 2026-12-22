import { GAME_CONFIG } from '../game.config';
import { startGame } from '../../_kit/src/boot';
import { PauseScene } from '../../_kit/src/scenes';
import { PartyScene, registerParty } from '../../_kit/src/partyui';
import { addBackground } from '../../_kit/src/tdui';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { MenuScene } from './scenes/MenuScene';

registerParty({
  gameId: 'carrom',
  menu: 'Menu',
  play: 'Game',
  background: (s) => addBackground(s, 'bg_carrom'),
});

void startGame({
  ...GAME_CONFIG,
  backgroundColor: '#17303f',
  scenes: [BootScene, MenuScene, GameScene, PauseScene, PartyScene],
  resizable: ['Menu'],
  windowEvents: false,
});
