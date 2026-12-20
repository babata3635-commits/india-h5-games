/** 连闯关比分：第 step 关用哪一关（from..to 里按种子挑，所有人一样，相邻两关不重复） */
export function raceLevelAt(seed: number, step: number, from: number, to: number): number {
  const n = to - from + 1;
  const pick = (i: number) => {
    let x = (seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0;
    x = Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0;
    x = Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0;
    return from + (((x ^ (x >>> 16)) >>> 0) % n);
  };
  let lv = pick(step);
  // 和上一关（按同样规则算出的）撞了就往后挪一关
  if (step > 0 && n > 1 && lv === raceLevelAt(seed, step - 1, from, to))
    lv = from + ((lv - from + 1) % n);
  return lv;
}
