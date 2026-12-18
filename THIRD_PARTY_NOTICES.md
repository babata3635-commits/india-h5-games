# 第三方开源软件声明

本仓库只使用 MIT / Apache-2.0 / BSD / CC0 / OFL 许可证的开源代码。新增依赖或引用代码时，请在这里登记。

## 运行时依赖（会打进产物）

| 名称             | 用途              | 许可证 | 地址                               |
| ---------------- | ----------------- | ------ | ---------------------------------- |
| Phaser 3         | 游戏引擎          | MIT    | https://github.com/phaserjs/phaser |
| Next.js          | 宿主页 / 大厅框架 | MIT    | https://github.com/vercel/next.js  |
| React、React DOM | 宿主页 / 大厅 UI  | MIT    | https://github.com/facebook/react  |

## 开发依赖（不进产物）

TypeScript（Apache-2.0）、Vite（MIT）、Vitest（MIT）、ESLint（MIT）、typescript-eslint（MIT）、Prettier（MIT）、Playwright（Apache-2.0）、sirv-cli（MIT）。

## 参考过但没有复制代码的项目

| 名称                      | 参考内容                      | 许可证 |
| ------------------------- | ----------------------------- | ------ |
| phaserjs/template-vite-ts | Phaser + Vite + TS 的工程结构 | MIT    |

## 原创内容

`packages/game-template/public/assets/` 和 `apps/host-demo/public/` 下的美术（SVG）以及游戏内的合成音效，均为本项目原创，不来自任何第三方素材。

## 字体（content/art/fonts，随游戏打包）

| 字体                  | 许可证  | 来源                                    | 许可证文件                                    |
| --------------------- | ------- | --------------------------------------- | --------------------------------------------- |
| Baloo 2               | OFL-1.1 | https://github.com/google/fonts (ofl/baloo2) | `content/art/fonts/OFL-Baloo2.txt`            |
| Noto Sans             | OFL-1.1 | https://github.com/google/fonts (ofl/notosans) | `content/art/fonts/OFL-NotoSans.txt`          |
| Noto Sans Devanagari  | OFL-1.1 | https://github.com/google/fonts (ofl/notosansdevanagari) | `content/art/fonts/OFL-NotoSansDevanagari.txt` |

三款首发游戏（games/runner、games/match3、games/cricket）的玩法代码、美术和音效均为原创，没有复制第三方游戏代码。
