/**
 * vite-node tools/probe.ts [从=1] [到=100] [每关几局=30]
 * 调难度用：看 bot 每关至少要给几步才过得去（分位数）、卡死几次，和现在给的步数比。
 */
import { botNeed } from '../src/logic/bot';
import { makeStage } from '../src/logic/stage';

const from = Number(process.argv[2] ?? 1);
const to = Number(process.argv[3] ?? 100);
const K = Number(process.argv[4] ?? 30);
console.log('stage moves  win%  | p25  p50  p75  p90  stuck | def');
for (let n = from; n <= to; n++) {
  const s = makeStage(n);
  const needs: number[] = [];
  for (let a = 1; a <= K; a++) needs.push(botNeed(n, a));
  const used = needs.filter((x) => Number.isFinite(x)).sort((x, y) => x - y);
  const stuck = K - used.length;
  const wins = used.filter((x) => x <= s.moves).length;
  const q = (p: number) =>
    String(used[Math.min(used.length - 1, Math.floor(used.length * p))] ?? '-').padStart(4);
  const desc = [
    `${s.size}x${s.size}`,
    s.goals
      .map((g) =>
        g.kind === 'make'
          ? `make${g.tier}x${g.count}`
          : g.kind === 'mobs'
            ? `mobs${g.count}`
            : g.kind,
      )
      .join('+'),
    s.mobs?.length ? `[${s.mobs.map((m) => m.type + (m.hp ?? '')).join(',')}]` : '',
    s.queue?.length ? `q[${s.queue.map((m) => m.type).join(',')}]` : '',
    s.stones.length ? `st${s.stones.length}` : '',
    s.ice.length ? `ice${s.ice.length}` : '',
    s.honey?.length ? `honey${s.honey.length}` : '',
    s.pits?.length ? `pit${s.pits.length}` : '',
    s.chilli ? 'chilli' : '',
    s.boss ? `${s.boss.type}${s.boss.hp}` : '',
    `sp[${s.spawn}]`,
  ]
    .filter(Boolean)
    .join(' ');
  console.log(
    `${String(n).padStart(4)} ${String(s.moves).padStart(5)} ${((wins / K) * 100).toFixed(0).padStart(4)}% |${q(0.25)} ${q(0.5)} ${q(0.75)} ${q(0.9)} ${String(stuck).padStart(5)} | ${desc}`,
  );
}
