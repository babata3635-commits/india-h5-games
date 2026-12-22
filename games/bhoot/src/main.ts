import './strings';
import { GAME_CONFIG } from '../game.config';
import { startGame } from '../../_kit/src/boot';
import { PartyScene } from '../../_kit/src/partyui';
import { RaceScene } from '../../_kit/src/race';
import { PauseScene } from '../../_kit/src/scenes';
import { BootScene } from './scenes/BootScene';
import { CodexScene } from './scenes/CodexScene';
import { GameScene } from './scenes/GameScene';
import { MenuScene } from './scenes/MenuScene';
import { WorkshopScene } from './scenes/WorkshopScene';

void startGame({
  ...GAME_CONFIG,
  backgroundColor: '#141a3c',
  scenes: [
    BootScene,
    MenuScene,
    WorkshopScene,
    CodexScene,
    GameScene,
    PauseScene,
    PartyScene,
    RaceScene,
  ],
  resizable: ['Menu', 'Workshop', 'Codex'],
});
