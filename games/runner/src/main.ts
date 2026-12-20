import { GAME_CONFIG } from '../game.config';
import { startGame } from '../../_kit/src/boot';
import { PartyScene, registerParty } from '../../_kit/src/partyui';
import { RaceScene } from '../../_kit/src/race';
import { PauseScene } from '../../_kit/src/scenes';
import { Backdrop } from './world';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { MenuScene } from './scenes/MenuScene';
import { ResultScene } from './scenes/ResultScene';

registerParty({
  gameId: 'runner',
  menu: 'Menu',
  play: 'Game',
  background: (s) => new Backdrop(s),
});

void startGame({
  ...GAME_CONFIG,
  backgroundColor: '#1d2b53',
  scenes: [BootScene, MenuScene, GameScene, PauseScene, ResultScene, PartyScene, RaceScene],
  resizable: ['Menu', 'Result'],
});
