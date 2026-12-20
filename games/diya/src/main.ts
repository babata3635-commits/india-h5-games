import { GAME_CONFIG } from '../game.config';
import { startGame } from '../../_kit/src/boot';
import { PauseScene } from '../../_kit/src/scenes';
import { PartyScene, registerParty } from '../../_kit/src/partyui';
import { RaceScene } from '../../_kit/src/race';
import { addBackground } from './scenes/lamp';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { MenuScene } from './scenes/MenuScene';

registerParty({
  gameId: GAME_CONFIG.gameId,
  menu: 'Menu',
  play: 'Game',
  background: (s) => addBackground(s),
});

void startGame({
  ...GAME_CONFIG,
  backgroundColor: '#1a1446',
  scenes: [BootScene, MenuScene, GameScene, PauseScene, PartyScene, RaceScene],
  resizable: ['Menu'],
});
