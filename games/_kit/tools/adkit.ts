/**
 * 「每局先送几个免费道具，用完看广告再拿」演算的公用外壳（跑在 node 里，用 vite-node）。
 * 各游戏的 tools/adkit.ts 只要提供：抽哪些关、有哪几种水平的机器人、要比的发法、怎么带着道具打一局。
 * 只算不改任何东西；最后一行打印 JSON，汇总脚本读它。
 *
 * 发法（kit）写成一串数字，每位是一种道具带几个，顺序由各游戏自己定（写在它的文件头上）。
 * 每种发法都用同一批种子，所以发法之间的差别不受手气影响。
 * 除了通过率，还记每种道具平均用掉几个：超出免费数量的部分就是「要看几次广告」。
 */
export interface AdkitRun {
  won: boolean;
  /** 每种道具这一局用掉几个（顺序同 kit） */
  used: number[];
}

export interface AdkitSpec<S> {
  game: string;
  /** 这次演算的备注（比如难度旋钮的值），原样写进 JSON */
  note?: string;
  stages: readonly number[];
  /** 这一关算在哪一段（报表按段汇总） */
  band(stage: number): string;
  skills: Readonly<Record<string, S>>;
  kits: readonly string[];
  /** 每关每种发法打几局 */
  tries: number;
  play(stage: number, attempt: number, skill: S, kit: number[]): AdkitRun;
}

export function runAdkit<S>(spec: AdkitSpec<S>) {
  const cells: Record<string, { wins: number; total: number; used: number[] }> = {};
  const t0 = Date.now();
  // 只想比某几种发法 / 某几种水平时（调难度旋钮用）：ADKIT_KITS=00,10 ADKIT_SKILLS=ref
  const kits = process.env.ADKIT_KITS?.split(',') ?? spec.kits;
  const only = process.env.ADKIT_SKILLS?.split(',');
  for (const [name, skill] of Object.entries(spec.skills) as [string, S][]) {
    if (only && !only.includes(name)) continue;
    for (const n of spec.stages)
      for (const kit of kits) {
        const give = [...kit].map(Number);
        const cell = (cells[`${name}|${spec.band(n)}|${kit}`] ??= {
          wins: 0,
          total: 0,
          used: give.map(() => 0),
        });
        for (let a = 1; a <= spec.tries; a++) {
          const r = spec.play(n, a, skill, give);
          cell.total++;
          if (r.won) cell.wins++;
          r.used.forEach((u, i) => (cell.used[i] = cell.used[i]! + u));
        }
      }
  }
  console.error(`${spec.game}: ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  console.log(JSON.stringify({ game: spec.game, note: spec.note ?? '', cells }));
}

/** 从 from 到 to 每隔 every 抽一关 */
export function sample(from: number, to: number, every: number): number[] {
  const out: number[] = [];
  for (let n = from; n <= to; n += every) out.push(n);
  return out;
}
