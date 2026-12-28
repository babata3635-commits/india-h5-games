import './strings';
import { GAME_CONFIG } from '../game.config';
import { startGame } from '../../_kit/src/boot';
import { PauseScene } from '../../_kit/src/scenes';
import { addBackground, makeMenuScene, makeWorkshopScene } from '../../_kit/src/tdui';
import { PartyScene, registerParty } from '../../_kit/src/partyui';
import { RaceScene } from '../../_kit/src/race';
import { DEF } from './def';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';

registerParty({
  gameId: DEF.gameId,
  menu: 'Menu',
  play: 'Game',
  background: (s) => addBackground(s, DEF.bg),
});

void startGame({
  ...GAME_CONFIG,
  backgroundColor: '#7ac35a',
  scenes: [
    BootScene,
    makeMenuScene(DEF),
    makeWorkshopScene(DEF),
    GameScene,
    PauseScene,
    PartyScene,
    RaceScene,
  ],
  resizable: ['Menu', 'Workshop'],
});
