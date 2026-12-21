/**
 * 剧情与装修（纯逻辑）：7 章 × 8 件，花星星一件件布置；每件 3 种风格随时可换。
 *
 * 装修 id `c<章>_<件>`（章 1–7，件 1–8），风格帧 `c<章>_<件>_<风格 0-2>`，场景背景 `venue_<章>`。
 * 7 章做完进入下一季：同一套 id 再来一遍，season +1，星价上调（订单级数上调在 orders.ts）。
 * 逻辑上无限循环。对白只给文本 key（`story.c1_3`、`story.c1_end`），文案在 i18n 里。
 */
import { GEN_CHAINS, TASKS_PER_CHAPTER, CHAINS, type ChainId } from './items';

export const CHAPTERS = [
  { n: 1, key: 'roka' },
  { n: 2, key: 'haldi' },
  { n: 3, key: 'mehendi' },
  { n: 4, key: 'sangeet' },
  { n: 5, key: 'baraat' },
  { n: 6, key: 'pheras' },
  { n: 7, key: 'reception' },
] as const;
export const CHAPTER_COUNT = CHAPTERS.length;
export const STYLES = 3;

// ───────── 数值 ─────────

/**
 * 每章 8 件装修合计要多少星星（第一季）。星星 ≈ 订单价值 ≈ 体力 × 生成器平均产出。
 * 第 1 章新手一口气能做大半；第 2 章起每章约 1–2 天（见 tools/sim.ts 的结论）。
 */
export const CHAPTER_STARS = [300, 1100, 1100, 1150, 1250, 1400, 1500];
/** 第二季起每章的基础星价（再乘季系数）：第 chapter 章 = BASE + STEP × (chapter − 1) */
export const SEASON_CHAPTER_BASE = 1600;
export const SEASON_CHAPTER_STEP = 40;
/** 一章里第 1..8 件的价格权重（合计 8）：越往后越贵 */
export const TASK_WEIGHTS = [0.4, 0.6, 0.8, 0.95, 1.05, 1.2, 1.4, 1.6];
/** 第三季起每季星价再 +SEASON_STAR_STEP，封顶 SEASON_STAR_MAX 倍 */
export const SEASON_STAR_STEP = 0.1;
export const SEASON_STAR_MAX = 1.4;

export interface StoryState {
  /** 第几季（从 1 开始） */
  season: number;
  /** 当前章（1–7） */
  chapter: number;
  /** 当前章已完成几件（0–7；做完第 8 件立刻进下一章） */
  task: number;
  /** 每件装修选的风格（没记 = 0） */
  styles: Record<string, number>;
  /** 累计做完多少章（跨季），上报进度用 */
  chaptersDone: number;
}

export const newStory = (): StoryState => ({
  season: 1,
  chapter: 1,
  task: 0,
  styles: {},
  chaptersDone: 0,
});

export const decorId = (chapter: number, piece: number) => `c${chapter}_${piece}`;
export const decorFrame = (chapter: number, piece: number, style: number) =>
  `c${chapter}_${piece}_${style}`;
export const venueFrame = (chapter: number) => `venue_${chapter}`;

/** 季系数：第二季 = 1，之后每季 +STEP，封顶 MAX */
export const seasonStarMult = (season: number) =>
  Math.min(SEASON_STAR_MAX, 1 + SEASON_STAR_STEP * Math.max(0, season - 2));
/** 一章 8 件合计多少星星 */
export function chapterStars(season: number, chapter: number): number {
  if (season <= 1) return CHAPTER_STARS[chapter - 1] ?? CHAPTER_STARS[CHAPTER_STARS.length - 1]!;
  return (SEASON_CHAPTER_BASE + SEASON_CHAPTER_STEP * (chapter - 1)) * seasonStarMult(season);
}

/** 第 season 季第 chapter 章第 piece 件（1–8）要多少星星 */
export function taskCost(season: number, chapter: number, piece: number): number {
  const raw = (chapterStars(season, chapter) / TASKS_PER_CHAPTER) * (TASK_WEIGHTS[piece - 1] ?? 1);
  // 小数字保留个位，大了取整到 5
  return raw < 40 ? Math.max(1, Math.round(raw)) : Math.round(raw / 5) * 5;
}

/** 剧情文本 key。第二季起用 `story.s2.` 前缀（之后各季共用）。 */
export function storyKey(season: number, chapter: number, part: number | 'intro' | 'end') {
  return `story.${season > 1 ? 's2.' : ''}c${chapter}_${part}`;
}

export interface DecorTask {
  id: string;
  season: number;
  chapter: number;
  /** 第几件（1–8） */
  piece: number;
  cost: number;
  /** 完成时的一句对白 */
  textKey: string;
  /** 现在选的风格 */
  style: number;
}

export function currentTask(s: StoryState): DecorTask {
  const piece = s.task + 1;
  const id = decorId(s.chapter, piece);
  return {
    id,
    season: s.season,
    chapter: s.chapter,
    piece,
    cost: taskCost(s.season, s.chapter, piece),
    textKey: storyKey(s.season, s.chapter, piece),
    style: s.styles[id] ?? 0,
  };
}

/** 本季已做完几件（解锁生成器用） */
export const seasonTasksDone = (s: StoryState) => (s.chapter - 1) * TASKS_PER_CHAPTER + s.task;
/** 上报用的“当前章节”：第二季接着编号（第二季第 1 章 = 8） */
export const chapterNumber = (s: StoryState) => (s.season - 1) * CHAPTER_COUNT + s.chapter;

/** 这件装修在本季是否已经摆上了 */
export function isBuilt(s: StoryState, chapter: number, piece: number): boolean {
  if (chapter < s.chapter) return true;
  return chapter === s.chapter && piece <= s.task;
}
/** 上一季（或更早）摆过：第二季的场景里还没重摆的位置可以显示旧的 */
export const wasBuilt = (s: StoryState, chapter: number, piece: number) =>
  s.season > 1 || isBuilt(s, chapter, piece);

/** 章末奖励 */
export interface ChapterReward {
  coins: number;
  energy: number;
  wand: number;
  scissors: number;
  clock: number;
}
export function chapterReward(season: number, chapter: number): ChapterReward {
  return {
    coins: 80 + 40 * chapter + 100 * Math.max(0, season - 1),
    energy: 50,
    wand: chapter % 2 === 0 ? 1 : 0,
    scissors: 1,
    clock: chapter % 2 === 1 ? 1 : 0,
  };
}

export interface TaskDone {
  task: DecorTask;
  /** 这一件做完后新解锁的链（生成器） */
  unlocked: ChainId[];
  /** 这一件是不是本章最后一件 */
  chapterDone: boolean;
  /** 章末剧情 key 和奖励（chapterDone 时有） */
  endKey?: string;
  reward?: ChapterReward;
  /** 做完第 7 章：进入了新的一季 */
  newSeason?: number;
}

/**
 * 完成当前装修任务（不管星星，星星由 game.ts 扣）。style 是玩家选的风格。
 * 返回做完了什么、解锁了什么；state 原地前进。
 */
export function completeTask(s: StoryState, style: number): TaskDone {
  const task = currentTask(s);
  const st = Number.isInteger(style) && style >= 0 && style < STYLES ? style : task.style;
  s.styles[task.id] = st;
  task.style = st;
  const before = seasonTasksDone(s);
  s.task++;
  const done: TaskDone = { task, unlocked: [], chapterDone: false };
  if (s.season === 1) {
    const after = before + 1;
    done.unlocked = GEN_CHAINS.filter(
      (c) => CHAINS[c].unlockAt > before && CHAINS[c].unlockAt <= after,
    );
  }
  if (s.task >= TASKS_PER_CHAPTER) {
    done.chapterDone = true;
    done.endKey = storyKey(s.season, s.chapter, 'end');
    done.reward = chapterReward(s.season, s.chapter);
    s.chaptersDone++;
    s.task = 0;
    if (s.chapter >= CHAPTER_COUNT) {
      s.chapter = 1;
      s.season++;
      done.newSeason = s.season;
    } else {
      s.chapter++;
    }
  }
  return done;
}

/** 换风格：只能换本季已经摆上的 */
export function setStyle(s: StoryState, id: string, style: number): boolean {
  const m = /^c([1-7])_([1-8])$/.exec(id);
  if (!m || !Number.isInteger(style) || style < 0 || style >= STYLES) return false;
  if (!wasBuilt(s, Number(m[1]), Number(m[2]))) return false;
  s.styles[id] = style;
  return true;
}

/** 读档用 */
export function parseStory(x: unknown): StoryState | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const o = x as Record<string, unknown>;
  const int = (v: unknown, lo: number, hi: number) =>
    Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
  if (!int(o.season, 1, 1e6) || !int(o.chapter, 1, CHAPTER_COUNT)) return undefined;
  if (!int(o.task, 0, TASKS_PER_CHAPTER - 1)) return undefined;
  const styles: Record<string, number> = {};
  if (o.styles && typeof o.styles === 'object') {
    for (const [k, v] of Object.entries(o.styles as Record<string, unknown>)) {
      if (/^c[1-7]_[1-8]$/.test(k) && int(v, 0, STYLES - 1)) styles[k] = v as number;
    }
  }
  const season = o.season as number;
  const chapter = o.chapter as number;
  return {
    season,
    chapter,
    task: o.task as number,
    styles,
    // 不信存档里的累计数，按季和章重算
    chaptersDone: (season - 1) * CHAPTER_COUNT + (chapter - 1),
  };
}
