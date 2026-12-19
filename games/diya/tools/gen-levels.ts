/**
 * 重新生成 levels/level-NNN.json：pnpm --filter @khelo/game-diya gen-levels
 * 生成是确定性的（固定种子），改了下面的表再跑就行。
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate, type GenSpec } from '../src/logic/generate';

const EASY: [number, number] = [1, 4];
const NORMAL: [number, number] = [0.6, 3];
const TIGHT: [number, number] = [0.45, 3];
const HARD: [number, number] = [0.35, 2];

const CORNERS5x4 = ['#..#', '....', '....', '....', '#..#'];
const RING5x5 = ['.....', '.....', '..#..', '.....', '.....'];
const DIAMOND6x5 = ['#...#', '.....', '.....', '.....', '.....', '#...#'];
const WINDOW6x6 = ['......', '.#..#.', '......', '......', '.#..#.', '......'];
const NOTCH7x6 = ['##..##', '......', '......', '......', '......', '......', '##..##'];
const HOURGLASS7x6 = ['......', '......', '#....#', '#....#', '#....#', '......', '......'];
const PILLARS7x6 = ['......', '.#..#.', '......', '..##..', '......', '.#..#.', '......'];

const SPECS: GenSpec[] = [
  { id: 1, rows: 3, cols: 3, branchy: 0.3, scramble: 0.45, slack: EASY, tutorial: 'diya.tut.turn' },
  { id: 2, rows: 4, cols: 3, branchy: 0.4, scramble: 0.6, slack: EASY, tutorial: 'diya.tut.all' },
  { id: 3, rows: 4, cols: 4, branchy: 0.4, scramble: 0.7, slack: EASY, tutorial: 'diya.tut.taps' },
  { id: 4, rows: 4, cols: 4, branchy: 0.5, scramble: 0.85, slack: EASY },
  { id: 5, rows: 5, cols: 4, branchy: 0.45, scramble: 0.85, slack: EASY },
  { id: 6, rows: 5, cols: 4, branchy: 0.5, locked: 3, slack: NORMAL, tutorial: 'diya.tut.locked' },
  { id: 7, rows: 5, cols: 4, branchy: 0.55, locked: 2, holes: CORNERS5x4, slack: NORMAL },
  { id: 8, rows: 5, cols: 5, branchy: 0.45, locked: 3, slack: NORMAL },
  { id: 9, rows: 5, cols: 5, branchy: 0.55, locked: 3, holes: RING5x5, slack: NORMAL },
  { id: 10, rows: 6, cols: 5, branchy: 0.5, locked: 3, slack: TIGHT },
  { id: 11, rows: 6, cols: 5, branchy: 0.6, locked: 4, holes: DIAMOND6x5, slack: NORMAL },
  { id: 12, rows: 6, cols: 5, branchy: 0.4, locked: 4, slack: TIGHT },
  {
    id: 13,
    rows: 5,
    cols: 4,
    branchy: 0.5,
    links: 1,
    locked: 2,
    slack: NORMAL,
    tutorial: 'diya.tut.linked',
  },
  { id: 14, rows: 5, cols: 5, branchy: 0.5, links: 1, locked: 3, slack: NORMAL },
  { id: 15, rows: 6, cols: 5, branchy: 0.55, links: 1, locked: 3, slack: TIGHT },
  { id: 16, rows: 6, cols: 5, branchy: 0.45, links: 2, locked: 3, slack: NORMAL },
  { id: 17, rows: 6, cols: 5, branchy: 0.6, links: 2, locked: 3, holes: DIAMOND6x5, slack: TIGHT },
  { id: 18, rows: 6, cols: 6, branchy: 0.5, links: 1, locked: 5, slack: NORMAL },
  { id: 19, rows: 6, cols: 6, branchy: 0.55, links: 2, locked: 4, holes: WINDOW6x6, slack: TIGHT },
  { id: 20, rows: 6, cols: 6, branchy: 0.45, links: 2, locked: 4, slack: HARD },
  { id: 21, rows: 6, cols: 6, branchy: 0.6, links: 2, locked: 5, slack: TIGHT },
  { id: 22, rows: 7, cols: 6, branchy: 0.5, links: 2, locked: 5, holes: NOTCH7x6, slack: TIGHT },
  { id: 23, rows: 7, cols: 6, branchy: 0.45, links: 2, locked: 6, slack: TIGHT },
  {
    id: 24,
    rows: 7,
    cols: 6,
    branchy: 0.6,
    links: 3,
    locked: 5,
    holes: HOURGLASS7x6,
    slack: TIGHT,
  },
  { id: 25, rows: 7, cols: 6, branchy: 0.5, links: 3, locked: 5, slack: HARD },
  { id: 26, rows: 7, cols: 6, branchy: 0.55, links: 2, locked: 5, holes: PILLARS7x6, slack: TIGHT },
  { id: 27, rows: 7, cols: 6, branchy: 0.4, links: 3, locked: 6, slack: TIGHT },
  { id: 28, rows: 7, cols: 6, branchy: 0.6, links: 3, locked: 5, holes: WINDOW6x6, slack: HARD },
  { id: 29, rows: 7, cols: 6, branchy: 0.5, links: 3, locked: 4, slack: HARD },
  { id: 30, rows: 7, cols: 6, branchy: 0.55, links: 4, locked: 4, slack: HARD },
];

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../levels');
for (const spec of SPECS) {
  const lv = generate(spec);
  const file = `level-${String(lv.id).padStart(3, '0')}.json`;
  writeFileSync(path.join(dir, file), JSON.stringify(lv, null, 2) + '\n');
  const cells = lv.start.join('').replace(/0/g, '').length;
  console.log(
    `${file}  ${lv.rows}x${lv.cols}  tiles ${cells}  par ${lv.par}  taps ${lv.taps}  stars ≤${lv.stars[0]}/≤${lv.stars[1]}`,
  );
}
