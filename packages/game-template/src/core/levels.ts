/** 关卡配置：levels/level-<n>.json（内容组维护）。每款游戏按自己的玩法改这个类型。 */
export interface LevelConfig {
  id: number;
  /** 天空渐变色，从上到下 */
  sky: string[];
  /** 初始速度（像素/秒）和每秒加速 */
  speed: number;
  speedGain: number;
  /** 跑完这段距离（像素）过关 */
  targetDistance: number;
  /** 障碍间距范围（像素） */
  gap: [number, number];
  obstacles: Array<'pot' | 'crate' | 'bird'>;
  /** 两个障碍之间出现金币的概率 */
  coinChance: number;
}

const files = import.meta.glob<LevelConfig>('../../levels/level-*.json', {
  eager: true,
  import: 'default',
});

export const LEVELS: LevelConfig[] = Object.values(files).sort((a, b) => a.id - b.id);

/** 超过最后一关后循环使用最后一关的配置，并按圈数加速。 */
export function getLevel(n: number): LevelConfig {
  const last = LEVELS[LEVELS.length - 1]!;
  if (n <= LEVELS.length) return LEVELS[n - 1] ?? last;
  const extra = n - LEVELS.length;
  return {
    ...last,
    id: n,
    speed: last.speed + extra * 40,
    targetDistance: last.targetDistance + extra * 2000,
  };
}
