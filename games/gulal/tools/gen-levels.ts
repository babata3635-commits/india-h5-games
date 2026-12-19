/**
 * 生成 levels/level-NNN.json：pnpm --filter @khelo/game-gulal gen-levels
 * 固定种子；每关都用求解器确认有解，par = 求解器步数。
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAP, isSolved, shortest, solve, type LevelData } from '../src/logic/sort';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Spec {
  id: number;
  colors: number;
  empty: number;
  hidden?: boolean;
  tutorial?: string;
}

const SPECS: Spec[] = [];
const COLORS = [
  2, 3, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 7, 8, 6, 7, 7, 8, 8, 8, 9, 9, 9, 9, 10, 10, 10, 10, 10,
];
COLORS.forEach((colors, i) => {
  const id = i + 1;
  SPECS.push({
    id,
    colors,
    empty: id === 1 ? 1 : 2,
    hidden: id >= 16 && id % 3 !== 2,
    tutorial:
      id === 1
        ? 'gulal.tut.pour'
        : id === 2
          ? 'gulal.tut.same'
          : id === 4
            ? 'gulal.tut.undo'
            : id === 16
              ? 'gulal.tut.hidden'
              : undefined,
  });
});

function make(spec: Spec): LevelData {
  for (let attempt = 0; attempt < 500; attempt++) {
    const rnd = rng(spec.id * 10_007 + attempt);
    const pool: number[] = [];
    for (let c = 1; c <= spec.colors; c++) for (let k = 0; k < CAP; k++) pool.push(c);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }
    const tubes: number[][] = [];
    for (let c = 0; c < spec.colors; c++) tubes.push(pool.slice(c * CAP, c * CAP + CAP));
    for (let e = 0; e < spec.empty; e++) tubes.push([]);
    if (isSolved(tubes)) continue;
    // 开局不要有整瓶同色或三层同色在顶上（太简单）
    if (tubes.some((t) => t.length === CAP && new Set(t).size === 1)) continue;
    if (tubes.some((t) => t.length && t.slice(-3).every((x) => x === t[t.length - 1]))) continue;
    const sol = solve(tubes, 400_000);
    if (!sol) continue;
    // 小关卡用广度优先求真正的最少步数；状态太多时退回深度优先的步数
    const par = shortest(tubes) ?? sol.length;
    const minPar = spec.colors === 2 ? 3 : spec.colors * 1.6;
    if (par < minPar) continue;
    return {
      id: spec.id,
      tubes,
      hidden: !!spec.hidden,
      par,
      stars: [par + Math.ceil(par * 0.15), par + Math.ceil(par * 0.5)],
      ...(spec.tutorial ? { tutorial: spec.tutorial } : {}),
    };
  }
  throw new Error(`level ${spec.id}: no solvable layout`);
}

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../levels');
for (const spec of SPECS) {
  const lv = make(spec);
  const file = `level-${String(lv.id).padStart(3, '0')}.json`;
  writeFileSync(path.join(dir, file), JSON.stringify(lv) + '\n');
  console.log(
    `${file}  colors ${spec.colors}  tubes ${lv.tubes.length}  hidden ${lv.hidden}  par ${lv.par}  stars ≤${lv.stars[0]}/≤${lv.stars[1]}`,
  );
}
