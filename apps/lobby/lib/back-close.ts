"use client";
// 手机返回键：有弹窗开着时只关最上面一层，没有弹窗时照旧退回上一页。
//
// 做法：弹窗打开时往浏览历史里压一条同网址的"垫片"，返回键先退掉垫片，我们借 popstate 关弹窗。
// 用按钮关弹窗时不立刻退掉垫片（异步的 history.back() 会和"关弹窗同时跳转页面"打架），
// 留着给下一个弹窗用；玩家在没有弹窗时按返回，再自动多退一步，感觉不到垫片。
import { useEffect, useRef } from "react";

/** 历史条目上的标记。id = 哪一页的，d = 第几层垫片（0 = 页面本身） */
type Mark = { id: string; d: number };
/** 返回 false = 这一下不关（比如正在显示自动生成的密码），弹窗留着 */
type OnBack = () => unknown;

const KEY = "k24Back";
const layers: Array<{ current: OnBack }> = [];
let at: Mark | null = null;
let listening = false;

const markOf = (state: unknown): Mark | null => (state as Record<string, Mark | undefined> | null)?.[KEY] ?? null;

function pushGuard() {
  let mark = markOf(window.history.state);
  if (!mark) {
    mark = { id: `${Date.now()}-${Math.random()}`, d: 0 };
    window.history.replaceState({ [KEY]: mark }, "");
  }
  at = { id: mark.id, d: mark.d + 1 };
  window.history.pushState({ [KEY]: at }, "");
}

function onPop(e: PopStateEvent) {
  const from = at;
  at = markOf(e.state);
  if (!from || !at || at.id !== from.id || at.d >= from.d) return; // 换页或前进，不是退掉垫片
  const top = layers[layers.length - 1];
  if (top) {
    if (top.current() === false) pushGuard();
  } else {
    window.history.go(at.d > 0 ? -at.d : -1); // 剩下的是没用的垫片：接着退，直到真的离开这一页
  }
}

/** 当前这一页压着几层垫片（判断"有没有上一页"时要减掉） */
export const backGuards = () => (typeof window === "undefined" ? 0 : (markOf(window.history.state)?.d ?? 0));

/** active 期间，手机返回键调用 onBack，不离开页面。弹窗组件里写一行即可；后打开的先关。 */
export function useBackClose(active: boolean, onBack: OnBack) {
  const cb = useRef(onBack);
  cb.current = onBack;
  useEffect(() => {
    if (!active) return;
    if (!listening) {
      listening = true;
      at = markOf(window.history.state);
      window.addEventListener("popstate", onPop);
    }
    layers.push(cb);
    if (backGuards() < layers.length) pushGuard();
    return () => {
      const i = layers.indexOf(cb);
      if (i >= 0) layers.splice(i, 1);
    };
  }, [active]);
}
