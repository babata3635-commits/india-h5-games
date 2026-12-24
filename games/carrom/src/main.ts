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
  backgroundColor: '#17303f',
  scenes: [BootScene, MenuScene, GameScene, PauseScene, PartyScene],
  resizable: ['Menu'],
  windowEvents: false,
});
