/**
 * pnpm --filter @khelo/game-bhoot sim [遍数=2] [血量倍数] [啃墙倍数]：bot 打战役 30 关（工坊按收益升级），
 *   每关输出：平均尝试次数、一次过的比例、星级、时长、升级 / 选卡次数、合成的进化 / 终极个数、每秒得分。
 * sim noup [到第几关=6] [遍数=3]：不升级工坊打前几关。
 * sim stage 17 [次数=8] [流派]：单看某一关（标准工坊）。流派 = fire storm swarm guns kite guard。
 * sim arche [每关次数=4] [关卡,逗号分隔]：各流派强制构筑的通过率对比（标准工坊）。
 * sim endless [局数=6] / sim party [局数=6]：无尽 / 好友对战。
 * sim perf：后期满构筑场景的单步耗时。
 * sim cap：战役 / 无尽 / 好友对战的最高得分速度，对照 scoreCap。
 */
import {
  ARCHETYPES,
  Bot,
  botCampaign,
  botEndless,
  botPlay,
  type BotRun,
  type CampaignRow,
} from '../src/logic/bot';
import { TOTAL_LEVELS, parLoadout } from '../src/logic/karkhana';
import { EVO_IDS, MAHA_IDS, SKILL_IDS, makeCard, type CardId } from '../src/logic/skills';
import {
  MAX_STAGE,
  SCORE_CAP,
  bossAt,
  makeEndless,
  makeStage,
  scoreCap,
  traitIdOf,
  tune,
} from '../src/logic/stage';
import { DT, World } from '../src/logic/world';

const arg = process.argv.slice(2);
const t0 = Date.now();
const pad = (v: string | number, n: number) => String(v).padStart(n);
const buildOf = (w: World) =>
  SKILL_IDS.filter((id) => w.lv(id) > 0)
    .map((id) => `${id}${w.lv(id)}`)
    .concat(EVO_IDS.filter((e) => w.has(e)).map((e) => e.toUpperCase()))
    .concat(MAHA_IDS.filter((e) => w.has(e)).map((e) => `★${e.toUpperCase()}`))
    .join(' ');
const avgOf = <T>(list: T[], f: (r: T) => number) =>
  list.reduce((s, r) => s + f(r), 0) / Math.max(1, list.length);
/** 一局里分数相对上限最紧的那一刻：score / scoreCap(t)。 */
const capUse = (r: BotRun) => Math.max(...r.marks.map((m) => m.score / scoreCap(m.t)));

function table(runs: CampaignRow[][]) {
  console.log(
    'stage trait            boss  tries  first%  stars   secs   lv  picks   evo  maha  items  shop%  score/s  stuck',
  );
  const stages = runs[0]!.map((r) => r.stage);
  for (const n of stages) {
    const part = runs.map((rows) => rows.find((r) => r.stage === n)!);
    const b = bossAt(n);
    const won = part.filter((r) => r.won);
    console.log(
      `${pad(n, 5)} ${traitIdOf(n).padEnd(16)} ${(b ? (b.mini ? 'mini' : 'BIG') : '').padStart(4)} ${pad(avgOf(part, (r) => r.attempts).toFixed(2), 6)} ${pad((avgOf(part, (r) => +(r.attempts === 1)) * 100).toFixed(0), 6)}% ${pad(avgOf(part, (r) => r.stars).toFixed(2), 6)} ${pad(avgOf(part, (r) => r.secs).toFixed(0), 6)} ${pad(avgOf(part, (r) => r.level).toFixed(1), 4)} ${pad(avgOf(part, (r) => r.picks).toFixed(1), 6)} ${pad(avgOf(part, (r) => r.evos).toFixed(2), 5)} ${pad(avgOf(part, (r) => r.mahas).toFixed(2), 5)} ${pad(avgOf(part, (r) => r.items).toFixed(1), 6)} ${pad(((avgOf(part, (r) => r.shop) / TOTAL_LEVELS) * 100).toFixed(0), 5)}% ${pad(avgOf(won, (r) => r.score / r.secs).toFixed(1), 8)} ${pad(part.length - won.length, 6)}`,
    );
  }
  const all = runs.flat();
  console.log(
    `overall: tries ${avgOf(all, (r) => r.attempts).toFixed(2)}  first ${(avgOf(all, (r) => +(r.attempts === 1)) * 100).toFixed(0)}%  stars ${avgOf(all, (r) => r.stars).toFixed(2)}  secs ${avgOf(all, (r) => r.secs).toFixed(0)}  picks ${avgOf(all, (r) => r.picks).toFixed(1)}  evo ${avgOf(all, (r) => r.evos).toFixed(2)}  maha ${avgOf(all, (r) => r.mahas).toFixed(2)}  (maha≥1 ${(avgOf(all, (r) => +(r.mahas >= 1)) * 100).toFixed(0)}%, ≥2 ${(avgOf(all, (r) => +(r.mahas >= 2)) * 100).toFixed(0)}%)  max score/s ${Math.max(...all.filter((r) => r.won).map((r) => r.score / r.secs)).toFixed(1)}`,
  );
  for (let c = 0; c < 5; c++) {
    const part = all.filter((r) => Math.floor((r.stage - 1) / 6) === c);
    if (part.length)
      console.log(
        `  chapter ${c + 1}: tries ${avgOf(part, (r) => r.attempts).toFixed(2)}  stars ${avgOf(part, (r) => r.stars).toFixed(2)}  maha ${avgOf(part, (r) => r.mahas).toFixed(2)}`,
      );
  }
}

/**
 * 后期满构筑的压力场景：第 30 关（标准工坊），18 张技能卡全 5 级 + 12 进化 + 6 终极全开（战役里拿不到这么多），bot 走位。
 * hpMul 把敌人血量放大，让场上的鬼堆到上限（真打的话早就输了，这里墙血锁满），量 step 的耗时。
 */
function perf(label: string, cards: CardId[], hpMul: number, secs = 240) {
  const def = makeStage(MAX_STAGE);
  def.hpScale *= hpMul;
  const w = new World(def, { loadout: parLoadout(MAX_STAGE) });
  for (const id of SKILL_IDS) if (id !== 'chai') w.build.lv[id] = 5;
  for (const id of cards) {
    w.state = 'pick';
    w.choices = [makeCard(w.build, id)];
    w.choose(0);
    w.state = 'play';
    w.choices = [];
  }
  const bot = new Bot(7);
  let total = 0;
  let worst = 0;
  let n = 0;
  let maxG = 0;
  let maxB = 0;
  let maxEv = 0;
  let sumG = 0;
  let sumB = 0;
  const all: number[] = [];
  for (let i = 0; i < secs / DT; i++) {
    if (w.state === 'pick') {
      w.choose(0);
      continue;
    }
    if (w.state !== 'play') break;
    // 不让它输：只量场面
    w.wall = w.wallMax;
    const x = bot.think(w);
    const a = performance.now();
    const ev = w.step(x);
    const d = performance.now() - a;
    total += d;
    n++;
    all.push(d);
    if (d > worst) worst = d;
    sumG += w.ghosts.length;
    sumB += w.bullets.length;
    maxG = Math.max(maxG, w.ghosts.length);
    maxB = Math.max(maxB, w.bullets.length);
    maxEv = Math.max(maxEv, ev.length);
  }
  all.sort((p, q) => p - q);
  console.log(
    `${label.padEnd(30)} steps ${pad(n, 5)}  avg ${(total / n).toFixed(3)}ms  p99 ${all[Math.floor(n * 0.99)]!.toFixed(3)}ms  worst ${worst.toFixed(3)}ms  ghosts avg ${(sumG / n).toFixed(0)} max ${maxG}  bullets avg ${(sumB / n).toFixed(0)} max ${maxB}  maxEv/step ${maxEv}`,
  );
}

/** 分数上限的“神仙玩家”：伤害给到几乎一碰就死，看得分速度的天花板（波次被压到最紧）。 */
const GOD = { dmg: 5000, rate: 2, wall: 50, xp: 3, startPicks: 2 };

// 调参用：TUNE='depthK=0.5,long=0.2' pnpm sim ...
for (const kv of (process.env.TUNE ?? '').split(',').filter(Boolean)) {
  const [k, v] = kv.split('=');
  (tune as Record<string, number>)[k!] = Number(v);
}
const mode = arg[0];
if (mode === 'stage') {
  const n = Number(arg[1] ?? 1);
  const tries = Number(arg[2] ?? 8);
  const plan = arg[3] ? ARCHETYPES[arg[3]] : undefined;
  console.log('try  won  secs   wall%  stars  score  lv picks  build');
  for (let a = 1; a <= tries; a++) {
    const r = botPlay(n, a, { plan }, parLoadout(n));
    const w = r.world;
    console.log(
      `${pad(a, 3)}  ${r.won ? ' yes' : '  no'} ${pad(r.secs.toFixed(1), 6)} ${pad(((w.wall / w.wallMax) * 100).toFixed(0), 6)} ${pad(w.stars(), 6)} ${pad(w.finalScore(), 6)} ${pad(w.level, 3)} ${pad(w.picks, 4)}  ${buildOf(w)}`,
    );
  }
} else if (mode === 'arche') {
  const tries = Number(arg[1] ?? 4);
  const stages = (arg[2] ?? '8,14,20,26,30').split(',').map(Number);
  console.log(`各流派强制构筑，标准工坊，每关 ${tries} 次：通过率 / 平均星 / 终极做出来的比例`);
  console.log(`archetype      ${stages.map((n) => `  st${String(n).padEnd(11)}`).join('')}   all`);
  const plans: [string, BotRun[]][] = [];
  for (const [name, plan] of [...Object.entries(ARCHETYPES), ['auto', undefined] as const]) {
    const all: BotRun[] = [];
    let line = `${name.padEnd(6)} ${String(plan ?? '').padEnd(8)}`;
    for (const n of stages) {
      const rs: BotRun[] = [];
      for (let a = 1; a <= tries; a++) rs.push(botPlay(n, a + 500, { plan }, parLoadout(n)));
      all.push(...rs);
      line += ` ${pad((avgOf(rs, (r) => +r.won) * 100).toFixed(0), 4)}% ${avgOf(rs, (r) => r.world.stars()).toFixed(1)}★ ${pad((avgOf(rs, (r) => +(r.mahas > 0)) * 100).toFixed(0), 3)}%`;
    }
    line += `  ${pad((avgOf(all, (r) => +r.won) * 100).toFixed(0), 4)}% ${avgOf(all, (r) => r.world.stars()).toFixed(2)}★ maha ${(avgOf(all, (r) => +(r.mahas > 0)) * 100).toFixed(0)}% secs ${avgOf(all, (r) => r.secs).toFixed(0)}`;
    console.log(line);
    plans.push([name, all]);
  }
} else if (mode === 'endless' || mode === 'party') {
  const runs = Number(arg[1] ?? 6);
  console.log('seed  secs  segment  wave  lv picks p@60s  evo maha  score  score/s  cap%  build');
  for (let s = 1; s <= runs; s++) {
    const r = botEndless(s, {}, 3600, mode);
    const w = r.world;
    console.log(
      `${pad(s, 4)} ${pad(r.secs.toFixed(0), 5)} ${pad(w.segment + 1, 8)} ${pad(w.wave, 5)} ${pad(w.level, 3)} ${pad(w.picks, 5)} ${pad(r.picks60, 5)} ${pad(r.evos, 4)} ${pad(r.mahas, 4)} ${pad(w.score, 6)} ${pad((w.score / r.secs).toFixed(1), 8)} ${pad((capUse(r) * 100).toFixed(0), 4)}%  ${buildOf(w)}`,
    );
  }
} else if (mode === 'noup') {
  const to = Number(arg[1] ?? 6);
  const runs = Number(arg[2] ?? 3);
  console.log('不升级工坊：');
  table(Array.from({ length: runs }, (_, i) => botCampaign(1, to, 1, 12, {}, false, i)));
} else if (mode === 'perf') {
  const all: CardId[] = [...EVO_IDS, ...MAHA_IDS];
  perf('热身（不计）', all, 300, 60);
  perf('正常强度', all, 1);
  perf('敌人血 ×300（场上常驻十几到五十只）', all, 300);
  perf('敌人打不死（堆到硬上限 110 只）', all, 1e6);
} else if (mode === 'cap') {
  console.log(`scoreCap(t) = ${SCORE_CAP.base} + ${SCORE_CAP.perSec} × t`);
  const show = (label: string, rs: BotRun[]) => {
    const rate = rs.map((r) => r.world.finalScore() / Math.max(1, r.secs));
    console.log(
      `${label.padEnd(28)} n=${pad(rs.length, 3)}  score/s avg ${avgOf(rate, (v) => v).toFixed(1)} max ${Math.max(...rate).toFixed(1)}  最紧时刻用掉上限的 ${(Math.max(...rs.map(capUse)) * 100).toFixed(0)}%`,
    );
  };
  const camp: BotRun[] = [];
  for (let n = 1; n <= MAX_STAGE; n++) camp.push(botPlay(n, 900, {}, parLoadout(n)));
  show('战役 1–30（标准工坊）', camp);
  const god: BotRun[] = [];
  for (let n = 1; n <= MAX_STAGE; n++) god.push(botPlay(n, 901, {}, GOD));
  show('战役 1–30（神仙玩家）', god);
  show(
    '无尽（bot）',
    [1, 2, 3, 4].map((s) => botEndless(s)),
  );
  const godRun = (seed: number, m: 'endless' | 'party', lim: number) => {
    const w = new World(null, { endless: makeEndless(seed, m), loadout: GOD, timeLimit: lim });
    const bot = new Bot(seed);
    const marks: BotRun['marks'] = [];
    for (let i = 0; i < lim / DT + 10 && (w.state === 'play' || w.state === 'pick'); i++) {
      if (w.state === 'pick') bot.pick(w);
      else {
        w.step(bot.think(w));
        if (Math.round(w.time / DT) % 600 === 0) marks.push({ t: w.time, score: w.score });
      }
    }
    marks.push({ t: w.time, score: w.finalScore() });
    return { world: w, secs: w.time, won: false, evos: 0, mahas: 0, picks60: 0, marks } as BotRun;
  };
  show(
    '无尽 10 分钟（神仙玩家）',
    [1, 2, 3].map((s) => godRun(s, 'endless', 600)),
  );
  for (const lim of [60, 120, 180]) {
    show(
      `好友对战 ${lim}s（bot）`,
      [1, 2, 3, 4].map((s) => botEndless(s, {}, 3600, 'party', lim)),
    );
    show(
      `好友对战 ${lim}s（神仙玩家）`,
      [1, 2, 3, 4].map((s) => godRun(s, 'party', lim)),
    );
  }
} else {
  const runs = Number(arg[0] ?? 2);
  if (arg[1]) tune.hp = Number(arg[1]);
  if (arg[2]) tune.atk = Number(arg[2]);
  table(Array.from({ length: runs }, (_, i) => botCampaign(1, MAX_STAGE, 1, 12, {}, true, i)));
}
console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`);
