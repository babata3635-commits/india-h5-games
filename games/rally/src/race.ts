/**
 * 比赛演出（纯函数）：服务端已经定好名次，这里只生成一条好看的「过程」：
 * 中途有超车，但最后按名次冲线。p(t) 是 0..1 的进度，t 是 0..1 的时间（1 = 冠军冲线）。
 */
export interface Lane {
  /** 冲线时间（冠军 = 1） */
  finish: number;
  amp: number;
  k: number;
  phase: number;
}

export function planRace(order: number[], rnd: () => number = Math.random): Lane[] {
  const lanes: Lane[] = new Array(order.length);
  let tFinish = 1;
  order.forEach((runner, place) => {
    if (place > 0) tFinish += 0.02 + rnd() * 0.05;
    lanes[runner] = {
      finish: tFinish,
      // 振幅 ≤ 0.12/k，保证速度始终为正（进度单调）
      amp: (rnd() * 2 - 1) * 0.1,
      k: 1 + Math.floor(rnd() * 2),
      phase: 0,
    };
  });
  return lanes;
}

/** 某辆车在时间 t 的进度（可以超过 1：冲线后继续往前开）。 */
export function progress(l: Lane, t: number) {
  const u = t / l.finish;
  if (u >= 1) return u;
  return u + (l.amp / l.k) * Math.sin(Math.PI * u * l.k) * Math.sin(Math.PI * u);
}
