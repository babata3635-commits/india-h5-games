/**
 * 生成 levels/levels.json：
 *   1. buildLevel(id) 给出每关的规则配置（投手、时机窗口、守备…）；
 *   2. 用中等水平机器人“打满全场”模拟 N 局，取得分分布；
 *   3. 按期望通过率（教学关 ≈ 90%，之后 ≈ 78% → 第 60 关 ≈ 44%，boss 关 50% → 40%）反推 target；
 *   4. 再用正常追分模式验证一遍，把结果写进每关的 sim 字段。
 *
 * 用法：pnpm --filter @khelo/game-chakka gen-levels [局数=600]
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BOTS, simBatter, simulateLevel, tuneTarget } from '../src/logic/bot';
import { LEVEL_COUNT, buildLevel, expectedUpgrade, type LevelConfig } from '../src/logic/levels';
import { lerp } from '../src/logic/rng';

/** 期望的 1 星通过率（中等机器人，不用 Sun 道具） */
export function desiredPass(level: LevelConfig): number {
  const d = (level.id - 1) / (LEVEL_COUNT - 1);
  // 前 3 关是教学关：几乎不会输
  if (level.id <= 3) return 0.93 - 0.02 * (level.id - 1);
  return level.boss ? lerp(0.5, 0.4, d) : lerp(0.78, 0.44, d);
}

export function generate(n: number): LevelConfig[] {
  const out: LevelConfig[] = [];
  for (let id = 1; id <= LEVEL_COUNT; id++) {
    const lv = buildLevel(id);
    const up = expectedUpgrade(id);
    const batter = simBatter(up);
    const dist = simulateLevel(lv, batter, BOTS.mid, n, 1000 + id, { batThrough: true });
    lv.target = tuneTarget(dist.scores, desiredPass(lv));
    // 用另一组种子验证（不是拿调参的那组样本自己验自己）
    const check = simulateLevel(lv, batter, BOTS.mid, n, 5000 + id);
    lv.sim = {
      bot: BOTS.mid.name,
      runs: n,
      pass: Math.round(check.pass * 1000) / 1000,
      avg: Math.round(dist.avgRuns * 10) / 10,
      upgrade: up,
    };
    out.push(lv);
  }
  return out;
}

export async function main(args: string[]) {
  const n = Number(args[0] ?? 600);
  const levels = generate(n);
  const file = resolve(process.cwd(), 'levels/levels.json');
  writeFileSync(file, JSON.stringify(levels, null, 2) + '\n');
  console.log('id venue    boss balls wk target  rpo   pass  avg');
  for (const l of levels) {
    console.log(
      [
        String(l.id).padStart(2),
        l.venue.padEnd(8),
        l.boss ? 'B' : ' ',
        String(l.balls).padStart(5),
        String(l.wickets).padStart(2),
        String(l.target).padStart(6),
        ((l.target * 6) / l.balls).toFixed(1).padStart(5),
        `${(l.sim!.pass * 100).toFixed(0)}%`.padStart(6),
        l.sim!.avg.toFixed(1).padStart(6),
      ].join(' '),
    );
  }
  console.log(`wrote ${file}`);
}
