/** pnpm --filter @khelo/game-bazaar show <关卡号...>：用字符画看一关的布局（数字 = 那个位置叠了几层）。 */
import { BOARD_H, BOARD_W } from '../src/logic/board';
import { makeStage } from '../src/logic/stage';

for (const n of process.argv.slice(2).map(Number)) {
  const s = makeStage(n);
  const grid = Array.from({ length: BOARD_H }, () => Array<number>(BOARD_W).fill(0));
  for (const t of s.tiles) {
    if (t.basket >= 0) continue;
    for (let dy = 0; dy < 2; dy++)
      for (let dx = 0; dx < 2; dx++)
        grid[t.y + dy]![t.x + dx] = Math.max(grid[t.y + dy]![t.x + dx]!, t.z + 1);
  }
  const special = (f: (t: (typeof s.tiles)[number]) => unknown) => s.tiles.filter(f).length;
  console.log(
    `#${n} ${s.template} theme=${s.theme} tiles=${s.tiles.length} kinds=${s.kinds.length} layers=${s.layers} baskets=${s.baskets}(${special((t) => t.basket >= 0)}) hidden=${special((t) => t.hidden)} ice=${special((t) => t.ice)} lock=${special((t) => t.lock)} gold=${special((t) => t.gold)} maxTray=${s.maxTray}`,
  );
  for (const row of grid) console.log('  ' + row.map((v) => (v ? v.toString(36) : '·')).join(''));
}
