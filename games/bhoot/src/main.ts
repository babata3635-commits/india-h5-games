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

// 高画质档的 2 倍美术（content/art/pipeline/hd 生成）：文件名 = 贴图键。只在高配设备进游戏后才下载
const hd = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('../assets/hd/*.webp', {
      eager: true,
      query: '?url',
      import: 'default',
    }),
  ).map(([path, url]) => [path.split('/').pop()!.replace('.webp', ''), url]),
);

void startGame({
  ...GAME_CONFIG,
  hd,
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
