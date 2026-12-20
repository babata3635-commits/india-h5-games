import { GAME_CONFIG } from '../game.config';
import { startGame } from '../../_kit/src/boot';
import { PartyScene, registerParty } from '../../_kit/src/partyui';
import { RaceScene } from '../../_kit/src/race';
import { PauseScene } from '../../_kit/src/scenes';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { MenuScene } from './scenes/MenuScene';

registerParty({
  gameId: 'chakka',
  menu: 'Menu',
  play: 'Game',
  background: (s) => s.add.rectangle(0, 0, s.scale.width, s.scale.height, 0x0b2545).setOrigin(0),
});

void startGame({
  ...GAME_CONFIG,
  backgroundColor: '#0b2545',
  scenes: [BootScene, MenuScene, GameScene, PauseScene, PartyScene, RaceScene],
  resizable: ['Menu'],
});
