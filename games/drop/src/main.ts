import { GAME_CONFIG } from '../game.config';
import { startGame } from '../../_kit/src/boot';
import { PauseScene } from '../../_kit/src/scenes';
import { BootScene } from './scenes/BootScene';
import { PlayScene } from './scenes/PlayScene';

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
  backgroundColor: '#1d2b53',
  scenes: [BootScene, PlayScene, PauseScene],
});
