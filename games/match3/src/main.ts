import { GAME_CONFIG } from '../game.config';
import { startGame } from '../../_kit/src/boot';
import { PauseScene } from '../../_kit/src/scenes';
import { PartyScene, registerParty } from '../../_kit/src/partyui';
import { RaceScene } from '../../_kit/src/race';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { MenuScene } from './scenes/MenuScene';

registerParty({
  gameId: GAME_CONFIG.gameId,
  menu: 'Menu',
  play: 'Game',
  background: (s) =>
    s.add
      .image(s.scale.width / 2, s.scale.height / 2, 'bg_board_1')
      .setDisplaySize(s.scale.width, s.scale.height),
});

void startGame({
  ...GAME_CONFIG,
  backgroundColor: '#6e3a1c',
  scenes: [BootScene, MenuScene, GameScene, PauseScene, PartyScene, RaceScene],
  resizable: ['Menu'],
});
