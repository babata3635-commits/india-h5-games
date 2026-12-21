# games/_kit（玩法组）

三款首发游戏共用的代码：启动、多语言、音效、UI 组件（用内容组的 `content/art/ui` 图集）、Sun 消耗流程、通用场景（加载/暂停）。
不是独立的包，各游戏用相对路径 `../../_kit/src/...` 引用，随游戏一起打包。

## 特效库 v2（`src/fx2.ts`）

新游戏的精品特效统一从这里拿（规范见 `content/art/style-guide-v2.md`）：`ring / glowPulse / flyTo / punch / shake / flash / streak / sparkleTrail / impact / comboBanner / comboEdge / vignette / ambient / pressFx / bigWin / loseFx`。
贴图不由 `makeFxTextures` 生成（免得老游戏的包带上 fx2）：用 fx2 的游戏在 Boot 的 `create` 里调 `ensureFx2Textures(scene)`；fx2 的每个函数也会兜底生成。演示页：

```
pnpm --filter @khelo/game-kit exec vite --config demo/vite.config.ts
# 打开 http://localhost:5399/fx2.html （?canvas=1 看 Canvas 降级，?reduce=1 看减少动效）
```
