# 第三方开源软件声明

本仓库只使用 MIT / Apache-2.0 / BSD / CC0 / OFL 许可证的开源代码。新增依赖或引用代码时，请在这里登记。

## 运行时依赖（会打进产物）

| 名称             | 用途              | 许可证 | 地址                               |
| ---------------- | ----------------- | ------ | ---------------------------------- |
| Phaser 3         | 游戏引擎          | MIT    | https://github.com/phaserjs/phaser |
| Next.js          | 宿主页 / 大厅框架 | MIT    | https://github.com/vercel/next.js  |
| React、React DOM | 宿主页 / 大厅 UI  | MIT    | https://github.com/facebook/react  |
| Hono             | sun-api 路由框架  | MIT    | https://github.com/honojs/hono     |

## 开发依赖（不进产物）

TypeScript（Apache-2.0）、Vite（MIT）、Vitest（MIT）、ESLint（MIT）、typescript-eslint（MIT）、Prettier（MIT）、Playwright（Apache-2.0）、Tailwind CSS（MIT）、PostCSS（MIT）、Wrangler（MIT / Apache-2.0）、@cloudflare/workers-types（MIT / Apache-2.0）、@vitejs/plugin-react（MIT）。

## 参考过但没有复制代码的项目

| 名称                      | 参考内容                      | 许可证 |
| ------------------------- | ----------------------------- | ------ |
| phaserjs/template-vite-ts | Phaser + Vite + TS 的工程结构 | MIT    |

## 原创内容

`packages/game-template/public/assets/` 和 `apps/lobby/public/covers/` 下的美术（SVG）以及游戏内的合成音效，均为本项目原创，不来自任何第三方素材。

背景音乐（v3）的旋律、和声、节奏为本项目原创，用 FluidR3_GM SoundFont（Frank Wen，MIT 许可）的乐器音色渲染，许可证见 `content/art/music/LICENSE-FluidR3_GM.txt`。

## 第三方游戏（不在本仓库内）

大厅目录里的 GameMonetize 游戏通过 iframe 嵌入对方的地址，游戏本体不在本仓库，也不能接入 Sun。

## 已移除

`cricket-3d`、`ludo-3d`、`sniper-arena` 三款游戏的代码来自没有许可证或许可证未确认的仓库，已从仓库删除，不得再拷回或参考其代码。

## 字体（content/art/fonts，随游戏打包）

| 字体                 | 许可证  | 来源                                                     | 许可证文件                                     |
| -------------------- | ------- | -------------------------------------------------------- | ---------------------------------------------- |
| Baloo 2              | OFL-1.1 | https://github.com/google/fonts (ofl/baloo2)             | `content/art/fonts/OFL-Baloo2.txt`             |
| Noto Sans            | OFL-1.1 | https://github.com/google/fonts (ofl/notosans)           | `content/art/fonts/OFL-NotoSans.txt`           |
| Noto Sans Devanagari | OFL-1.1 | https://github.com/google/fonts (ofl/notosansdevanagari) | `content/art/fonts/OFL-NotoSansDevanagari.txt` |

三款首发游戏（games/runner、games/match3、games/cricket）的玩法代码、美术和音效均为原创，没有复制第三方游戏代码。
