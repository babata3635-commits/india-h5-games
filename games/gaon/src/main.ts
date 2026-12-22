import './strings';
import { GAME_CONFIG } from '../game.config';
import { startGame } from '../../_kit/src/boot';
import { PartyScene } from '../../_kit/src/partyui';
import { RaceScene } from '../../_kit/src/race';
import { PauseScene } from '../../_kit/src/scenes';
import { makeStageMenu } from '../../_kit/src/stageui';
import { DEF } from './def';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';

void startGame({
  ...GAME_CONFIG,
  backgroundColor: '#86bd55',
  scenes: [BootScene, makeStageMenu(DEF), GameScene, PauseScene, PartyScene, RaceScene],
  resizable: ['Menu'],
});
