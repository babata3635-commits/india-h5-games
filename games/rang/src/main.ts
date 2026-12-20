import { GAME_CONFIG } from '../game.config';
import { startGame } from '../../_kit/src/boot';
import { PauseScene } from '../../_kit/src/scenes';
import { PartyScene, registerParty } from '../../_kit/src/partyui';
import { RaceScene } from '../../_kit/src/race';
import { addBackground } from './scenes/art';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { MenuScene } from './scenes/MenuScene';

registerParty({
  gameId: GAME_CONFIG.gameId,
  menu: 'Menu',
  play: 'Game',
  background: (s) => addBackground(s, 'bg_holi'),
});

void startGame({
  ...GAME_CONFIG,
  backgroundColor: '#7fd1f2',
  scenes: [BootScene, MenuScene, GameScene, PauseScene, PartyScene, RaceScene],
  resizable: ['Menu'],
});
