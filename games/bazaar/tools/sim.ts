/**
 * pnpm --filter @khelo/game-bazaar sim [到第几关=999] [步长=1] [k=v ...]
 * 让 bot 打整个战役，看难度曲线。k=v 临时改 tune（如 open=1.1 cap=1）。
 */
import { botCampaign } from '../src/logic/bot';
import { tune } from '../src/logic/stage';

const args = process.argv.slice(2);
const nums = args.filter((a) => !a.includes('=')).map(Number);
for (const a of args.filter((x) => x.includes('='))) {
  const [k, v] = a.split('=');
  if (k && k in tune) (tune as Record<string, number>)[k] = Number(v);
}
const to = nums[0] ?? 999;
const step = nums[1] ?? 1;
const t0 = Date.now();
const rows = botCampaign(to, 40, step);
const bucket = Math.max(1, Math.round(50 / step));
type Row = (typeof rows)[number];
const line = (label: string, part: Row[]) => {
  if (!part.length) return;
  const avg = (f: (r: Row) => number) => part.reduce((s, r) => s + f(r), 0) / part.length;
  console.log(
    `${label.padEnd(9)}${(avg((r) => +(r.attempts === 1)) * 100).toFixed(0).padStart(7)}%  ${avg(
      (r) => r.attempts,
    )
      .toFixed(2)
      .padStart(7)}  ${String(Math.max(...part.map((r) => r.attempts))).padStart(8)}  ${avg(
      (r) => r.tiles,
    )
      .toFixed(0)
      .padStart(6)}  ${avg((r) => r.kinds)
      .toFixed(1)
      .padStart(6)}  ${avg((r) => r.layers)
      .toFixed(1)
      .padStart(6)}  ${String(part.filter((r) => !r.won).length).padStart(5)}`,
  );
};
console.log(`tune ${JSON.stringify(tune)}`);
console.log('stages   firstTry  avgTries  maxTries   tiles   kinds  layers  stuck');
for (let i = 0; i < rows.length; i += bucket) {
  const part = rows.slice(i, i + bucket);
  line(`${part[0]!.stage}-${part[part.length - 1]!.stage}`, part);
}
console.log('—');
line(
  '1-10',
  rows.filter((r) => r.stage <= 10),
);
line(
  'normal',
  rows.filter((r) => r.stage % 10 !== 0),
);
line(
  'boss',
  rows.filter((r) => r.stage % 10 === 0),
);
line('all', rows);
const hard = rows.filter((r) => r.attempts > 8).map((r) => `${r.stage}(${r.attempts})`);
console.log(`>8 tries: ${hard.length ? hard.join(' ') : 'none'}`);
console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`);
