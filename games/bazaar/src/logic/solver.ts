/**
 * 求解器：从当前局面出发，能不能把牌全部清空。
 *
 * 深度优先搜索 + 走法排序（先凑得成的、再续得上的）+ 失败局面记忆 + 节点上限。
 * 求解器是“全知”的：看得见盖布下面和篮子里面的种类。冰块只是多点一下，不影响可解性，这里忽略。
 * 局面的键：还剩哪些牌 + 每把锁还剩几下（货槽内容由“已经拿走了哪些牌”唯一决定，不用另记）。
 *
 * 只依赖一份很薄的局面描述（SolveInput），棋盘类 Bazaar 直接满足它。
 */
import { makeRng } from '../../../_kit/src/td';
import { TRAY_CAP, buildLinks } from './geo';

export interface SolveTile {
  kind: number;
  x: number;
  y: number;
  z: number;
  basket: number;
  lock: number;
  where: 'board' | 'tokri' | 'tray' | 'thela' | 'gone';
}
export interface SolveInput {
  tiles: readonly SolveTile[];
  /** 货槽里的牌 id（tiles 的下标）。 */
  tray: readonly number[];
}
export interface SolveResult {
  /** 找到了一条清空的路。 */
  solved: boolean;
  /** 搜完了（没被节点上限打断）：solved=false 且 exhausted=true 才是真的无解。 */
  exhausted: boolean;
  nodes: number;
  /** 解：依次拿哪些牌（tiles 的下标）。 */
  path: number[];
}

export function solve(g: SolveInput, limit = 20000): SolveResult {
  const T = g.tiles;
  const n = T.length;
  let K = 0;
  for (const t of T) if (t.kind + 1 > K) K = t.kind + 1;
  const onBoard = (i: number) => T[i]!.where === 'board';
  const { above, below } = buildLinks(T, (i) => !onBoard(i));
  const cover = new Int16Array(n);
  const alive = new Uint8Array(n);
  const lock = new Int8Array(n);
  const stacks: number[][] = [];
  let left = 0;
  for (let i = 0; i < n; i++) {
    const t = T[i]!;
    if (t.where === 'board' || t.where === 'tokri' || t.where === 'thela') {
      alive[i] = 1;
      left++;
    }
    if (t.where === 'board') {
      cover[i] = above[i]!.length;
      lock[i] = t.lock;
    } else if (t.where === 'tokri') (stacks[t.basket] ??= []).push(i);
  }
  for (const s of stacks) s?.sort((a, b) => T[a]!.z - T[b]!.z);
  const trayCnt = new Int8Array(K);
  let occ = 0;
  for (const id of g.tray) {
    trayCnt[T[id]!.kind]!++;
    occ++;
  }

  // Zobrist：每块牌两个 32 位数，锁再按“剩几下”各配一组
  const zr = makeRng(0x5eed1e);
  const z1 = new Uint32Array(n * 5);
  const z2 = new Uint32Array(n * 5);
  for (let i = 0; i < n * 5; i++) {
    z1[i] = Math.floor(zr.next() * 4294967296);
    z2[i] = Math.floor(zr.next() * 4294967296);
  }
  let h1 = 0;
  let h2 = 0;
  const flip = (slot: number) => {
    h1 ^= z1[slot]!;
    h2 ^= z2[slot]!;
  };
  for (let i = 0; i < n; i++) {
    if (!alive[i]) continue;
    flip(i * 5);
    if (lock[i]! > 0) flip(i * 5 + Math.min(4, lock[i]!));
  }

  const failed = new Set<number>();
  const path: number[] = [];
  let nodes = 0;
  let cut = false;
  const pickCnt = new Int16Array(K);

  const canPick = (i: number) => {
    if (!alive[i]) return false;
    const t = T[i]!;
    if (t.where === 'thela') return true;
    if (t.where === 'tokri') {
      const s = stacks[t.basket]!;
      return s[s.length - 1] === i;
    }
    return cover[i] === 0 && lock[i] === 0;
  };

  function dfs(): boolean {
    if (left === 0) return true;
    if (nodes >= limit) {
      cut = true;
      return false;
    }
    nodes++;
    const key = (h1 >>> 0) * 2097152 + (h2 >>> 11);
    if (failed.has(key)) return false;

    const moves: number[] = [];
    pickCnt.fill(0);
    for (let i = 0; i < n; i++)
      if (canPick(i)) {
        moves.push(i);
        pickCnt[T[i]!.kind]!++;
      }
    const score = (i: number) => {
      const k = T[i]!.kind;
      const tc = trayCnt[k]!;
      const pk = pickCnt[k]!;
      let s = below[i]!.length * 0.5;
      if (tc === 2) s += 1000;
      else if (tc === 1) s += pk >= 2 ? 800 : 300;
      else s += pk >= 3 ? 600 : pk === 2 ? 150 - occ * 10 : 50 - occ * 10;
      return s;
    };
    const ranked = moves.map((i) => ({ i, s: score(i) })).sort((a, b) => b.s - a.s);

    for (const { i } of ranked) {
      const t = T[i]!;
      const k = t.kind;
      const clears = trayCnt[k] === 2;
      if (!clears && occ + 1 >= TRAY_CAP) continue;
      // 走一步
      alive[i] = 0;
      left--;
      flip(i * 5);
      if (t.where === 'board') for (const b of below[i]!) cover[b]!--;
      else if (t.where === 'tokri') stacks[t.basket]!.pop();
      const unlocked: number[] = [];
      if (clears) {
        trayCnt[k] = 0;
        occ -= 2;
        for (let j = 0; j < n; j++)
          if (alive[j] && lock[j]! > 0 && cover[j] === 0 && T[j]!.where === 'board') {
            flip(j * 5 + Math.min(4, lock[j]!));
            lock[j]!--;
            if (lock[j]! > 0) flip(j * 5 + Math.min(4, lock[j]!));
            unlocked.push(j);
          }
      } else {
        trayCnt[k]!++;
        occ++;
      }
      path.push(i);
      if (dfs()) return true;
      path.pop();
      // 退一步
      if (clears) {
        for (const j of unlocked) {
          if (lock[j]! > 0) flip(j * 5 + Math.min(4, lock[j]!));
          lock[j]!++;
          flip(j * 5 + Math.min(4, lock[j]!));
        }
        trayCnt[k] = 2;
        occ += 2;
      } else {
        trayCnt[k]!--;
        occ--;
      }
      if (t.where === 'board') for (const b of below[i]!) cover[b]!++;
      else if (t.where === 'tokri') stacks[t.basket]!.push(i);
      flip(i * 5);
      alive[i] = 1;
      left++;
      if (cut) return false;
    }
    failed.add(key);
    return false;
  }

  const solved = dfs();
  return { solved, exhausted: !cut, nodes, path: solved ? path.slice() : [] };
}
