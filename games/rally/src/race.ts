/**
 * 比赛演出（纯函数）：服务端已经定好名次，这里只生成一条好看的「过程」：
 * 中途有超车、有时冠军后来居上、有时冲线只差一点点（照片判定），但最后一定按名次冲线。
 * p(t) 是 0..1 的进度，t 是 0..1 的时间（1 = 冠军冲线）。演出用的随机数只影响画面，不影响结果。
 */
export interface Lane {
  /** 冲线时间（冠军 = 1） */
  finish: number;
  amp: number;
  k: number;
  phase: number;
}

export interface RacePlan {
  lanes: Lane[];
  /** 冠亚军冲线只差一点点 */
  photo: boolean;
  /** 冠军前半程落后，后半程反超 */
  comeback: boolean;
}

export function planRace(order: number[], rnd: () => number = Math.random): RacePlan {
  const lanes: Lane[] = new Array(order.length);
  const photo = rnd() < 0.35;
  const comeback = rnd() < 0.45;
  // 反超剧本里，抢跑领先的是哪一辆输家
  const rabbit = 1 + Math.floor(rnd() * (order.length - 1));
  let tFinish = 1;
  order.forEach((runner, place) => {
    if (place === 1 && photo) tFinish += 0.004 + rnd() * 0.004;
    else if (place > 0) tFinish += 0.02 + rnd() * 0.05;
    // 振幅 ≤ 0.12/k，保证速度始终为正（进度单调）
    let amp = (rnd() * 2 - 1) * 0.1;
    let k = 1 + Math.floor(rnd() * 2);
    if (comeback && place === 0) {
      amp = -(0.07 + rnd() * 0.03);
      k = 1;
    } else if (comeback && place === rabbit) {
      amp = 0.08 + rnd() * 0.02;
      k = 1;
    }
    lanes[runner] = { finish: tFinish, amp, k, phase: 0 };
  });
  return { lanes, photo, comeback };
}

/** 某辆车在时间 t 的进度（可以超过 1：冲线后继续往前开）。 */
export function progress(l: Lane, t: number) {
  const u = t / l.finish;
  if (u >= 1) return u;
  return u + (l.amp / l.k) * Math.sin(Math.PI * u * l.k) * Math.sin(Math.PI * u);
}
