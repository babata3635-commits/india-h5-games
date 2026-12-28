import { describe, expect, it } from 'vitest';
import { makeRng } from '../../_kit/src/td';
import {
  BASE_SCORE,
  BOARD_H,
  BOARD_W,
  Bazaar,
  COMBO_WINDOW,
  GOLD_SCORE,
  THELA_CAP,
  TRAY_CAP,
  WAVE_BONUS,
  covers,
  overlap,
  type Ev,
  type StageDef,
  type TileDef,
} from '../src/logic/board';
import { botCampaign, botMove, botPlay, playPath, solve } from '../src/logic/bot';
import { CALIB } from '../src/logic/calib';
import { deal } from '../src/logic/deal';
import {
  ENDLESS_FROM,
  KINDS_PER_THEME,
  MAX_STAGE,
  TEMPLATES,
  THEMES,
  THEME_ITEMS,
  kindIds,
  makeEndless,
  makeStage,
  refCheck,
  refill,
  stageSeed,
  startEndless,
  themeOf,
} from '../src/logic/stage';

type Spec = Partial<TileDef> & { kind: number };
/** 手摆一关：没写位置的牌从左到右排在第 0 层，互不重叠。 */
function stage(specs: Spec[], over: Partial<StageDef> = {}): StageDef {
  const tiles: TileDef[] = specs.map((s, id) => ({
    id,
    x: s.basket !== undefined && s.basket >= 0 ? 0 : (id % 7) * 2,
    y: s.basket !== undefined && s.basket >= 0 ? 0 : Math.floor(id / 7) * 2,
    z: 0,
    basket: -1,
    ...s,
  }));
  const kinds = Math.max(...tiles.map((t) => t.kind)) + 1;
  return {
    n: 1,
    boss: false,
    theme: 'spice',
    kinds: kindIds('spice').slice(0, kinds),
    template: 'test',
    layers: 1,
    baskets: 0,
    tiles,
    order: [],
    maxTray: 0,
    ...over,
  };
}
const flat = (kinds: number[]) => stage(kinds.map((kind) => ({ kind })));
/** 第 n 关去掉小怪、Boss 和陷阱（只看牌堆本身）。 */
function plainStage(n: number): StageDef {
  const s = makeStage(n);
  return {
    ...s,
    foes: undefined,
    villain: undefined,
    gift: undefined,
    tiles: s.tiles.map((t) => ({ ...t, fake: undefined, chain: undefined, fuse: undefined })),
  };
}
const types = (ev: Ev[]) => ev.map((e) => e.t);
const find = <T extends Ev['t']>(ev: Ev[], t: T) =>
  ev.find((e) => e.t === t) as Extract<Ev, { t: T }> | undefined;

describe('重叠与可拿', () => {
  it('两块牌相距不到 2 个半格才算重叠', () => {
    expect(overlap({ x: 0, y: 0 }, { x: 1, y: 1 })).toBe(true);
    expect(overlap({ x: 0, y: 0 }, { x: 1, y: 0 })).toBe(true);
    expect(overlap({ x: 0, y: 0 }, { x: 2, y: 0 })).toBe(false);
    expect(overlap({ x: 0, y: 0 }, { x: 1, y: 2 })).toBe(false);
    expect(covers({ x: 1, y: 1, z: 1 }, { x: 0, y: 0, z: 0 })).toBe(true);
    expect(covers({ x: 1, y: 1, z: 0 }, { x: 0, y: 0, z: 1 })).toBe(false);
    expect(covers({ x: 1, y: 1, z: 0 }, { x: 0, y: 0, z: 0 })).toBe(false);
  });

  it('被更高层的牌压着就拿不了，拿走上面的才露出来', () => {
    const g = new Bazaar(
      stage([
        { kind: 0, x: 0, y: 0, z: 0 },
        { kind: 0, x: 2, y: 0, z: 0 },
        { kind: 0, x: 1, y: 1, z: 1 }, // 压着前两块
        { kind: 1, x: 6, y: 0, z: 0 },
      ]),
    );
    expect(g.canTake(0)).toBe(false);
    expect(g.canTake(1)).toBe(false);
    expect(g.canTake(2)).toBe(true);
    expect(g.canTake(3)).toBe(true);
    expect(g.coverOf(0)).toBe(1);
    expect(g.freeTiles()).toEqual([2, 3]);
    expect(g.wouldFree(2)).toEqual([0, 1]);
    const ev = g.take(2);
    expect(ev.filter((e) => e.t === 'free').map((e) => (e as { id: number }).id)).toEqual([0, 1]);
    expect(g.freeTiles()).toEqual([0, 1, 3]);
    expect(g.take(99)).toEqual([]);
  });

  it('要所有压着它的牌都拿走才行', () => {
    const g = new Bazaar(
      stage([
        { kind: 0, x: 2, y: 0, z: 0 },
        { kind: 1, x: 1, y: 0, z: 1 },
        { kind: 2, x: 3, y: 0, z: 2 },
      ]),
    );
    g.take(1);
    expect(g.canTake(0)).toBe(false);
    g.take(2);
    expect(g.canTake(0)).toBe(true);
  });
});

describe('货槽', () => {
  it('同类插在同类后面，否则放末尾', () => {
    const g = new Bazaar(flat([0, 1, 0, 2, 1, 0, 1, 2, 2]));
    expect(find(g.take(0), 'move')).toMatchObject({ id: 0, from: 'board', index: 0 });
    expect(find(g.take(1), 'move')!.index).toBe(1);
    expect(find(g.take(2), 'move')!.index).toBe(1); // A 插到 A 后面，B 被挤到右边
    expect(g.trayKinds()).toEqual([0, 0, 1]);
    expect(find(g.take(3), 'move')!.index).toBe(3);
    expect(find(g.take(4), 'move')!.index).toBe(3);
    expect(g.trayKinds()).toEqual([0, 0, 1, 1, 2]);
    expect(g.tray).toEqual([0, 2, 1, 4, 3]);
  });

  it('凑满三张立刻消掉', () => {
    const g = new Bazaar(flat([0, 1, 0, 2, 1, 0, 1, 2, 2]));
    g.take(1);
    g.take(0);
    g.take(2);
    const ev = g.take(5);
    expect(types(ev)).toEqual(['move', 'clear']);
    const c = find(ev, 'clear')!;
    expect(c.ids).toEqual([0, 2, 5]);
    expect(c.kind).toBe(0);
    expect(c.index).toBe(1);
    expect(c.gained).toBe(BASE_SCORE);
    expect(g.trayKinds()).toEqual([1]);
    expect(g.groups).toBe(1);
    expect(g.left).toBe(6);
    expect(g.remaining).toBe(5);
  });

  it('放满 7 张消不掉就输', () => {
    const g = new Bazaar(flat([0, 1, 2, 3, 4, 5, 6, 0, 0]));
    for (let id = 0; id < 6; id++) expect(types(g.take(id))).toEqual(['move']);
    expect(g.state).toBe('play');
    const ev = g.take(6);
    expect(find(ev, 'lose')).toEqual({ t: 'lose', reason: 'full' });
    expect(g.state).toBe('lost');
    expect(g.tray.length).toBe(TRAY_CAP);
    expect(g.take(7)).toEqual([]);
    expect(g.freeTiles()).toEqual([]);
  });

  it('第 7 张正好凑成三张就不算输', () => {
    const g = new Bazaar(flat([0, 1, 2, 3, 4, 0, 0, 5, 5]));
    for (const id of [0, 1, 2, 3, 4, 5]) g.take(id);
    expect(g.tray.length).toBe(6);
    const ev = g.take(6);
    expect(types(ev)).toEqual(['move', 'clear']);
    expect(g.state).toBe('play');
    expect(g.tray.length).toBe(4);
  });

  it('全部清空就赢', () => {
    const g = new Bazaar(flat([0, 0, 0, 1, 1, 1]));
    for (const id of [0, 1, 2, 3, 4]) g.take(id);
    expect(g.state).toBe('play');
    expect(types(g.take(5))).toEqual(['move', 'clear', 'win']);
    expect(g.state).toBe('won');
    expect(g.left).toBe(0);
  });
});

describe('篮子', () => {
  const make = () =>
    new Bazaar(
      stage(
        [
          { kind: 0, basket: 0, z: 0 },
          { kind: 1, basket: 0, z: 1 },
          { kind: 0, basket: 0, z: 2 },
          { kind: 0 },
          { kind: 1 },
          { kind: 1 },
        ],
        { baskets: 1 },
      ),
    );

  it('只有最上面一张拿得到', () => {
    const g = make();
    expect(g.basketTop(0)).toBe(2);
    expect(g.basketLeft(0)).toBe(3);
    expect(g.basketTiles(0)).toEqual([0, 1, 2]);
    expect(g.canTake(2)).toBe(true);
    expect(g.canTake(1)).toBe(false);
    expect(g.faceUp(2)).toBe(true);
    expect(g.faceUp(1)).toBe(false);
    expect(g.wouldFree(2)).toEqual([1]);
    const ev = g.take(2);
    expect(find(ev, 'tokri')).toEqual({ t: 'tokri', basket: 0, top: 1, left: 2 });
    expect(find(ev, 'move')!.from).toBe('tokri');
    expect(g.canTake(1)).toBe(true);
    expect(g.faceUp(1)).toBe(true);
  });

  it('拿空以后 top 是 -1', () => {
    const g = make();
    g.take(2);
    g.take(1);
    expect(find(g.take(0), 'tokri')).toEqual({ t: 'tokri', basket: 0, top: -1, left: 0 });
    expect(g.basketTop(0)).toBe(-1);
  });
});

describe('推车', () => {
  it('移出最左边 3 张，推车上的牌可以拿回来', () => {
    const g = new Bazaar(flat([0, 1, 2, 3, 0, 0, 1, 1, 2, 2, 3, 3]));
    for (const id of [0, 1, 2, 3]) g.take(id);
    expect(g.canMoveOut()).toBe(true);
    const ev = g.moveOut();
    expect(ev).toEqual([{ t: 'out', ids: [0, 1, 2], slots: [0, 1, 2] }]);
    expect(g.tray).toEqual([3]);
    expect(g.thelaTiles()).toEqual([0, 1, 2]);
    expect(g.tile(1).where).toBe('thela');
    expect(g.canTake(1)).toBe(true);
    expect(g.remaining).toBe(11);
    const back = g.take(1);
    expect(find(back, 'move')).toMatchObject({ id: 1, from: 'thela', index: 1 });
    expect(g.thela.slice(0, 3)).toEqual([0, -1, 2]);
    expect(g.thelaRoom()).toBe(THELA_CAP - 2);
  });

  it('最多两排 6 张，放不下就用不了', () => {
    const g = new Bazaar(flat([0, 1, 2, 3, 4, 5, 6, 7, 8, 0, 0, 1]));
    for (const id of [0, 1, 2]) g.take(id);
    g.moveOut();
    for (const id of [3, 4, 5]) g.take(id);
    expect(g.moveOut()).toEqual([{ t: 'out', ids: [3, 4, 5], slots: [3, 4, 5] }]);
    for (const id of [6, 7, 8]) g.take(id);
    expect(g.canMoveOut()).toBe(false);
    expect(g.moveOut()).toEqual([]);
    // 拿回一张后空出一格，但货槽有 4 张、要挪 3 张，还是不行
    g.take(0);
    expect(g.canMoveOut()).toBe(false);
  });

  it('货槽不足 3 张时有几张挪几张；空的不能用', () => {
    const g = new Bazaar(flat([0, 1, 0, 0, 1, 1]));
    expect(g.canMoveOut()).toBe(false);
    g.take(0);
    expect(g.moveOut()).toEqual([{ t: 'out', ids: [0], slots: [0] }]);
  });
});

describe('盖布', () => {
  it('被压着时是背面，露出来才翻开；一开始就露着的直接是正面', () => {
    const g = new Bazaar(
      stage([
        { kind: 0, x: 0, y: 0, z: 0, hidden: true },
        { kind: 1, x: 1, y: 1, z: 1, hidden: true },
        { kind: 1, x: 6, y: 0, z: 0 },
      ]),
    );
    expect(g.faceUp(1)).toBe(true); // 顶上没东西：盖布不生效
    expect(g.faceUp(0)).toBe(false);
    expect(g.seen(0)).toBe(false);
    const ev = g.take(1);
    expect(find(ev, 'reveal')).toEqual({ t: 'reveal', id: 0, kind: 0 });
    expect(g.faceUp(0)).toBe(true);
  });

  it('正上方被完全盖住的牌玩家看不见（seen），错开的看得见', () => {
    const g = new Bazaar(
      stage([
        { kind: 0, x: 0, y: 0, z: 0 },
        { kind: 1, x: 0, y: 0, z: 1 },
        { kind: 0, x: 6, y: 0, z: 0 },
        { kind: 1, x: 7, y: 1, z: 1 },
      ]),
    );
    expect(g.seen(0)).toBe(false);
    expect(g.seen(2)).toBe(true);
  });
});

describe('铜锁', () => {
  it('露着的锁每消一组减 1，减到 0 才能拿', () => {
    const g = new Bazaar(
      stage([
        { kind: 2, x: 0, y: 4, z: 0, lock: 2 },
        { kind: 0 },
        { kind: 0 },
        { kind: 0 },
        { kind: 1 },
        { kind: 1 },
        { kind: 1 },
        { kind: 2, x: 4, y: 4 },
        { kind: 2, x: 8, y: 4 },
      ]),
    );
    expect(g.isFree(0)).toBe(true);
    expect(g.canTake(0)).toBe(false);
    expect(g.take(0)).toEqual([]);
    g.take(1);
    g.take(2);
    expect(find(g.take(3), 'unlock')).toEqual({ t: 'unlock', id: 0, left: 1 });
    expect(g.canTake(0)).toBe(false);
    g.take(4);
    g.take(5);
    expect(find(g.take(6), 'unlock')).toEqual({ t: 'unlock', id: 0, left: 0 });
    expect(g.canTake(0)).toBe(true);
  });

  it('还被压着的锁不计数', () => {
    const g = new Bazaar(
      stage([
        { kind: 1, x: 0, y: 4, z: 0, lock: 1 },
        { kind: 1, x: 1, y: 5, z: 1 },
        { kind: 0 },
        { kind: 0 },
        { kind: 0 },
        { kind: 1, x: 6, y: 4 },
        { kind: 2, x: 10, y: 4 },
        { kind: 2, x: 10, y: 8 },
        { kind: 2, x: 6, y: 8 },
      ]),
    );
    g.take(2);
    g.take(3);
    expect(find(g.take(4), 'unlock')).toBeUndefined();
    expect(g.tile(0).lock).toBe(1);
    g.take(1); // 露出来了，但还得再消一组
    expect(g.canTake(0)).toBe(false);
    g.take(6);
    g.take(7);
    expect(find(g.take(8), 'unlock')).toEqual({ t: 'unlock', id: 0, left: 0 });
  });

  it('露着的全锁着、没牌可点 = 卡死，算输', () => {
    const g = new Bazaar(
      stage([{ kind: 0, lock: 1 }, { kind: 0 }, { kind: 0, x: 8, y: 8, lock: 1 }]),
    );
    expect(find(g.take(1), 'lose')).toEqual({ t: 'lose', reason: 'stuck' });
    const ev = g.revive();
    expect(ev.filter((e) => e.t === 'unlock').length).toBe(2);
    expect(g.state).toBe('play');
    g.take(0);
    expect(find(g.take(2), 'win')).toBeTruthy();
  });
});

describe('冰块', () => {
  it('第一下敲碎，第二下才拿走', () => {
    const g = new Bazaar(stage([{ kind: 0, ice: true }, { kind: 0 }, { kind: 0 }]));
    expect(g.canTake(0)).toBe(true);
    expect(g.take(0)).toEqual([{ t: 'crack', id: 0 }]);
    expect(g.tile(0).where).toBe('board');
    expect(g.tile(0).ice).toBe(false);
    expect(g.tray).toEqual([]);
    expect(g.steps).toBe(1);
    expect(types(g.take(0))).toEqual(['move']);
    expect(g.steps).toBe(2);
  });

  it('敲冰不算进连击的间隔', () => {
    const g = new Bazaar(
      stage([
        { kind: 0 },
        { kind: 0 },
        { kind: 0 },
        { kind: 1, ice: true },
        { kind: 1, ice: true },
        { kind: 1, ice: true },
      ]),
    );
    playPath(g, [0, 1, 2]);
    for (const id of [3, 4, 5]) g.take(id); // 三下全是敲冰
    expect(g.sinceClear).toBe(0);
    g.take(3);
    g.take(4);
    expect(find(g.take(5), 'clear')!.combo).toBe(1);
  });
});

describe('金牌与连击', () => {
  it('含金牌的组额外加分、加金币', () => {
    const g = new Bazaar(stage([{ kind: 0, gold: true }, { kind: 0 }, { kind: 0, gold: true }]));
    g.take(0);
    g.take(1);
    const c = find(g.take(2), 'clear')!;
    expect(c.gold).toBe(2);
    expect(c.gained).toBe(BASE_SCORE + 2 * GOLD_SCORE);
    expect(g.coins).toBe(2);
    expect(g.score).toBe(BASE_SCORE + 2 * GOLD_SCORE);
  });

  it('两次消除之间拿牌不超过 COMBO_WINDOW 张就连击 +1，分数 ×(1+0.1×combo)', () => {
    const g = new Bazaar(flat([0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3]));
    const gains: number[] = [];
    const combos: number[] = [];
    for (let id = 0; id < 12; id++) {
      const c = find(g.take(id), 'clear');
      if (c) {
        gains.push(c.gained);
        combos.push(c.combo);
      }
    }
    expect(combos).toEqual([0, 1, 2, 3]);
    expect(gains).toEqual([30, 33, 36, 39]);
    expect(g.score).toBe(138);
    expect(g.combo).toBe(3);
  });

  it('隔得太久连击归零', () => {
    expect(COMBO_WINDOW).toBe(4);
    const g = new Bazaar(flat([0, 0, 0, 1, 2, 3, 4, 3, 3, 4, 4, 1, 1, 2, 2]));
    playPath(g, [0, 1, 2]);
    // 1 张杂牌 + 3 张同类 = 4 步，还算连击
    playPath(g, [3, 5, 7]);
    expect(find(g.take(8), 'clear')!.combo).toBe(1);
    // 2 张杂牌 + 3 张 = 5 步，断了
    playPath(g, [4, 11, 6, 9, 10]);
    expect(g.combo).toBe(0);
    expect(g.groups).toBe(3);
  });

  it('连击封顶在 10（×2）', () => {
    const kinds: number[] = [];
    for (let k = 0; k < 14; k++) kinds.push(k, k, k);
    const g = new Bazaar(flat(kinds));
    let last = 0;
    for (let id = 0; id < kinds.length; id++) {
      const c = find(g.take(id), 'clear');
      if (c) last = c.gained;
    }
    expect(g.combo).toBe(10);
    expect(last).toBe(BASE_SCORE * 2);
    expect(g.state).toBe('won');
  });
});

describe('撤回', () => {
  it('把上一张拿的牌放回原处，下面的牌重新被压住', () => {
    const g = new Bazaar(
      stage([
        { kind: 0, x: 0, y: 0, z: 0, hidden: true },
        { kind: 1, x: 1, y: 1, z: 1 },
        { kind: 1, x: 6, y: 0 },
        { kind: 1, x: 10, y: 0 },
        { kind: 0, x: 6, y: 6 },
        { kind: 0, x: 10, y: 6 },
      ]),
    );
    expect(g.canUndo()).toBe(false);
    g.take(1);
    expect(g.canTake(0)).toBe(true);
    expect(g.canUndo()).toBe(true);
    expect(g.undo()).toEqual([{ t: 'undo', id: 1, to: 'board', slot: -1, covered: [0] }]);
    expect(g.tray).toEqual([]);
    expect(g.tile(1).where).toBe('board');
    expect(g.canTake(0)).toBe(false);
    expect(g.canTake(1)).toBe(true);
    expect(g.remaining).toBe(6);
    expect(g.faceUp(0)).toBe(true); // 已经看过的不再盖回去
    expect(g.canUndo()).toBe(false);
  });

  it('可以连着撤；已经消掉的组撤不回来', () => {
    const g = new Bazaar(flat([0, 1, 2, 0, 0, 1, 1, 2, 2]));
    g.take(0);
    g.take(1);
    g.take(2);
    expect(g.undo()[0]).toMatchObject({ id: 2 });
    expect(g.undo()[0]).toMatchObject({ id: 1 });
    expect(g.tray).toEqual([0]);
    g.take(3);
    g.take(4); // 消掉了
    expect(g.canUndo()).toBe(false);
    expect(g.undo()).toEqual([]);
  });

  it('篮子和推车里拿的也能撤回去', () => {
    const g = new Bazaar(
      stage(
        [
          { kind: 0, basket: 0, z: 0 },
          { kind: 1, basket: 0, z: 1 },
          { kind: 2 },
          { kind: 3 },
          { kind: 3 },
          { kind: 3 },
        ],
        {
          baskets: 1,
        },
      ),
    );
    g.take(1);
    expect(g.basketTop(0)).toBe(0);
    expect(g.undo()[0]).toMatchObject({ id: 1, to: 'tokri' });
    expect(g.basketTop(0)).toBe(1);
    g.take(2);
    g.moveOut();
    expect(g.canUndo()).toBe(false); // 用过移出就不能再往前撤
    g.take(2);
    expect(g.undo()[0]).toMatchObject({ id: 2, to: 'thela', slot: 0 });
    expect(g.thela[0]).toBe(2);
    expect(g.tile(2).where).toBe('thela');
  });

  it('撤回后连击间隔也还原', () => {
    const g = new Bazaar(flat([0, 0, 0, 1, 2, 3, 1, 1]));
    playPath(g, [0, 1, 2, 3]);
    expect(g.sinceClear).toBe(1);
    g.undo();
    expect(g.sinceClear).toBe(0);
  });
});

describe('吸铁石', () => {
  it('从被压着的地方直接取牌补齐，上面的牌不动，下面的牌该露就露', () => {
    const g = new Bazaar(
      stage([
        { kind: 2, x: 0, y: 0, z: 0, hidden: true }, // 最底下
        { kind: 0, x: 0, y: 0, z: 1 }, // 夹在中间：会被吸走
        { kind: 1, x: 1, y: 1, z: 2 }, // 压在最上面
        { kind: 0, x: 6, y: 0 },
        { kind: 0, x: 10, y: 0 },
        { kind: 1, x: 6, y: 6 },
        { kind: 1, x: 10, y: 6 },
        { kind: 2, x: 6, y: 10 },
        { kind: 2, x: 10, y: 10 },
      ]),
    );
    g.take(3);
    expect(g.magnetKind()).toBe(0);
    const ev = g.magnet();
    const m = find(ev, 'magnet')!;
    expect(m.kind).toBe(0);
    expect(m.trayIds).toEqual([3]);
    expect(m.ids).toEqual([1, 4]); // 先取压得深的
    const c = find(ev, 'clear')!;
    expect(c.ids.sort()).toEqual([1, 3, 4]);
    expect(c.magnet).toBe(true);
    expect(g.tile(1).where).toBe('gone');
    expect(g.tile(2).where).toBe('board'); // 上面的还在
    expect(g.canTake(2)).toBe(true);
    expect(g.canTake(0)).toBe(false); // 最底下的仍被最上面那块压着
    expect(g.coverOf(0)).toBe(1);
    expect(g.tray).toEqual([]);
    g.take(2);
    expect(g.canTake(0)).toBe(true);
    expect(g.faceUp(0)).toBe(true);
  });

  it('取走中间的牌后，只被它压着的牌露出来', () => {
    const g = new Bazaar(
      stage([
        { kind: 1, x: 0, y: 0, z: 0, hidden: true },
        { kind: 0, x: 1, y: 1, z: 1 },
        { kind: 0, x: 6, y: 0 },
        { kind: 0, x: 10, y: 0 },
        { kind: 1, x: 6, y: 6 },
        { kind: 1, x: 10, y: 6 },
      ]),
    );
    const ev = g.magnet(); // 货槽空：取场上最多的一种（并列取编号小的）
    expect(find(ev, 'magnet')).toMatchObject({ kind: 0, trayIds: [] });
    expect(find(ev, 'free')).toEqual({ t: 'free', id: 0 });
    expect(find(ev, 'reveal')).toEqual({ t: 'reveal', id: 0, kind: 1 });
    expect(g.remaining).toBe(3);
  });

  it('货槽里数量最多的优先，并列取靠左的；货槽 6 张也能用', () => {
    const g = new Bazaar(flat([0, 1, 2, 3, 4, 1, 4, 0, 0, 1, 2, 2, 3, 3, 4]));
    for (const id of [0, 1, 2, 3, 4, 5]) g.take(id);
    expect(g.tray.length).toBe(6);
    expect(g.trayKinds()).toEqual([0, 1, 1, 2, 3, 4]);
    expect(g.magnetKind()).toBe(1);
    const ev = g.magnet();
    expect(find(ev, 'clear')!.ids).toEqual([1, 5, 9]);
    expect(g.trayKinds()).toEqual([0, 2, 3, 4]);
    expect(g.magnetKind()).toBe(0); // 并列：最左边那种
  });

  it('能从篮子中间取，也能赢', () => {
    const g = new Bazaar(
      stage(
        [
          { kind: 0, basket: 0, z: 0 },
          { kind: 1, basket: 0, z: 1 },
          { kind: 1, basket: 0, z: 2 },
          { kind: 0 },
          { kind: 0 },
          { kind: 1 },
        ],
        {
          baskets: 1,
        },
      ),
    );
    const ev = g.magnet();
    expect(find(ev, 'magnet')!.kind).toBe(0);
    expect(g.basketTiles(0)).toEqual([1, 2]);
    expect(find(g.magnet(), 'win')).toBeTruthy();
    expect(g.canMagnet()).toBe(false);
  });
});

describe('洗牌', () => {
  it('位置不变、各种类的数量不变、洗完仍然可解', () => {
    for (const n of [7, 26, 60, 83, 99]) {
      const def = plainStage(n);
      const g = new Bazaar(def, { seed: 5 });
      const rng = makeRng(n);
      for (let i = 0; i < def.tiles.length / 3 && g.state === 'play'; i++) g.take(botMove(g, rng));
      if (g.state !== 'play') continue;
      const count = () => {
        const c: number[] = [];
        for (const t of g.tiles)
          if (t.where === 'board' || t.where === 'tokri') c[t.kind] = (c[t.kind] ?? 0) + 1;
        return c;
      };
      const pos = g.tiles.map((t) => [t.x, t.y, t.z, t.where]);
      const before = count();
      const tray = g.tray.slice();
      const ev = g.shuffle();
      expect(ev.length).toBe(1);
      const s = find(ev, 'shuffle')!;
      expect(s.solvable).toBe(true);
      expect(count()).toEqual(before);
      expect(g.tiles.map((t) => [t.x, t.y, t.z, t.where])).toEqual(pos);
      expect(g.tray).toEqual(tray);
      for (const c of s.changes) expect(g.tile(c.id).kind).toBe(c.kind);
      const r = solve(g, 200000);
      expect(r.solved).toBe(true);
      playPath(g, r.path);
      expect(g.state).toBe('won');
    }
  });

  it('同一个种子洗出来一样', () => {
    const a = new Bazaar(makeStage(40), { seed: 9 });
    const b = new Bazaar(makeStage(40), { seed: 9 });
    const c = new Bazaar(makeStage(40), { seed: 10 });
    expect(a.shuffle()).toEqual(b.shuffle());
    expect(a.shuffle()).toEqual(b.shuffle());
    expect(a.tiles.map((t) => t.kind)).not.toEqual(c.shuffle() && c.tiles.map((t) => t.kind));
  });

  it('随机洗不出解时改用发牌构造（货槽里已有的牌也算进去）', () => {
    // 直接验证 deal：货槽里有 A×2、B×1，推车上有一张 A
    const tiles = [
      { id: 0, x: 0, y: 0, z: 0, basket: -1, lock: 0, fixed: -1 },
      { id: 1, x: 1, y: 1, z: 1, basket: -1, lock: 0, fixed: -1 },
      { id: 2, x: 6, y: 0, z: 0, basket: -1, lock: 0, fixed: -1 },
      { id: 3, x: 6, y: 6, z: 0, basket: 0, lock: 0, fixed: -1 },
      { id: 4, x: 6, y: 6, z: 1, basket: 0, lock: 0, fixed: -1 },
      { id: 9, x: 0, y: 0, z: 0, basket: -1, lock: 0, fixed: 0 },
    ];
    const res = deal(tiles, {
      need: [0, 2, 3],
      tray: [2, 1, 0],
      cap: 6,
      open: 0.5,
      rng: makeRng(3),
    })!;
    expect(res).not.toBeNull();
    expect(res.order.length).toBe(6);
    expect([...res.kind.values()].sort()).toEqual([1, 1, 2, 2, 2]);
    expect(res.order.indexOf(1)).toBeLessThan(res.order.indexOf(0));
    expect(res.order.indexOf(4)).toBeLessThan(res.order.indexOf(3));
  });
});

describe('复活', () => {
  it('把最左边 3 张移到推车，继续玩', () => {
    const g = new Bazaar(flat([0, 1, 2, 3, 4, 5, 6, 0, 0]));
    for (let id = 0; id < 7; id++) g.take(id);
    expect(g.canRevive()).toBe(true);
    expect(g.shuffle()).toEqual([]);
    expect(g.magnet()).toEqual([]);
    expect(g.undo()).toEqual([]);
    const ev = g.revive();
    expect(types(ev)).toEqual(['out', 'revive']);
    expect(g.state).toBe('play');
    expect(g.tray).toEqual([3, 4, 5, 6]);
    expect(g.thelaTiles()).toEqual([0, 1, 2]);
    expect(g.canRevive()).toBe(false);
    g.take(7);
    g.take(8);
    expect(find(g.take(0), 'clear')).toBeTruthy();
  });

  it('推车放不下就放回棋盘：先找空位', () => {
    const kinds = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
    const g = new Bazaar(flat(kinds));
    playPath(g, [0, 1, 2]);
    g.moveOut();
    playPath(g, [3, 4, 5]);
    g.moveOut();
    playPath(g, [6, 7, 8, 9, 10, 11, 12]);
    expect(g.state).toBe('lost');
    const ev = g.revive();
    const back = find(ev, 'back')!;
    expect(back.placed.map((p) => p.id)).toEqual([6, 7, 8]);
    expect(g.tray).toEqual([9, 10, 11, 12]);
    for (const p of back.placed) {
      expect(g.tile(p.id).where).toBe('board');
      expect(g.canTake(p.id)).toBe(true);
      expect(p.x % 2).toBe(0);
      expect(p.x).toBeLessThanOrEqual(BOARD_W - 2);
      expect(p.y).toBeLessThanOrEqual(BOARD_H - 2);
      // 没有压到别的牌
      expect(g.tiles.some((t) => t.id !== p.id && t.where === 'board' && overlap(t, p))).toBe(
        false,
      );
    }
    expect(g.remaining).toBe(1 + 6 + 3);
  });

  it('棋盘没空位就在最上面加一层', () => {
    // 7×8 铺满
    const specs: Spec[] = [];
    for (let j = 0; j < 8; j++)
      for (let i = 0; i < 7; i++) specs.push({ kind: 20 + j * 7 + i, x: i * 2, y: j * 2 });
    for (let k = 0; k < 13; k++) specs.push({ kind: k, basket: 0, z: k });
    const g = new Bazaar(stage(specs, { baskets: 1 }));
    const take = (count: number) => {
      for (let i = 0; i < count; i++) g.take(g.basketTop(0));
    };
    take(3);
    g.moveOut();
    take(3);
    g.moveOut();
    take(7);
    expect(g.state).toBe('lost');
    const back = find(g.revive(), 'back')!;
    expect(back.placed.map((p) => p.z)).toEqual([1, 1, 1]);
    for (const p of back.placed) expect(g.canTake(p.id)).toBe(true);
    // 新加的 3 块各压住一块底层牌
    expect(g.freeTiles().length).toBe(56 - 3 + 3 + 6);
    expect(g.canTake(7 * 7 + 1)).toBe(false);
  });
});

describe('存档', () => {
  it('serialize → JSON → restore 完全一致，接着玩结果也一样', () => {
    const def = makeStage(88);
    const a = new Bazaar(def, { seed: 3 });
    const rng = makeRng(1);
    for (let i = 0; i < 30; i++) a.take(botMove(a, rng));
    a.moveOut();
    a.take(botMove(a, rng));
    const save = JSON.parse(JSON.stringify(a.serialize())) as ReturnType<Bazaar['serialize']>;
    const b = Bazaar.restore(save);
    expect(b.serialize()).toEqual(a.serialize());
    expect(b.freeTiles()).toEqual(a.freeTiles());
    expect(b.kinds).toEqual(a.kinds);
    expect(b.stage.theme).toBe(def.theme);
    expect(b.canUndo()).toBe(a.canUndo());
    expect(b.undo()).toEqual(a.undo());
    expect(b.shuffle()).toEqual(a.shuffle());
    const r1 = makeRng(7);
    const r2 = makeRng(7);
    for (let i = 0; i < 400 && a.state === 'play'; i++) {
      expect(b.take(botMove(b, r2))).toEqual(a.take(botMove(a, r1)));
    }
    expect(b.serialize()).toEqual(a.serialize());
    expect(b.state).toBe(a.state);
  });

  it('输了的局面读回来还能复活', () => {
    const g = new Bazaar(flat([0, 1, 2, 3, 4, 5, 6, 0, 0]));
    for (let id = 0; id < 7; id++) g.take(id);
    const b = Bazaar.restore(JSON.parse(JSON.stringify(g.serialize())));
    expect(b.state).toBe('lost');
    expect(types(b.revive())).toEqual(['out', 'revive']);
  });
});

describe('求解器', () => {
  it('能解的找得到解，照着走确实清空', () => {
    for (const n of [1, 5, 10, 37, 64, 80, 95, 100]) {
      const g = new Bazaar(plainStage(n));
      const r = solve(g, 50000);
      expect(r.solved).toBe(true);
      expect(r.path.length).toBe(g.tiles.length);
      playPath(g, r.path);
      expect(g.state).toBe('won');
    }
  });

  it('无解的能判出来', () => {
    // A 压着 B，B 压着两张 A……拿不到第三张 A 之前货槽不会满，但 C 只有两张露着
    const g = new Bazaar(flat([0, 1, 2, 3, 4, 5, 6, 0, 0]));
    for (let id = 0; id < 6; id++) g.take(id);
    const r = solve(g);
    expect(r.solved).toBe(false);
    expect(r.exhausted).toBe(true);
    const tiny = new Bazaar(
      stage([{ kind: 0, lock: 1 }, { kind: 0 }, { kind: 0, x: 8, y: 8, lock: 1 }]),
    );
    expect(solve(tiny).solved).toBe(false);
  });

  it('把货槽里已有的牌和推车算进去', () => {
    const g = new Bazaar(flat([0, 1, 2, 3, 0, 0, 1, 1, 2, 2, 3, 3]));
    playPath(g, [0, 1, 2, 3]);
    g.moveOut();
    const r = solve(g);
    expect(r.solved).toBe(true);
    playPath(g, r.path);
    expect(g.state).toBe('won');
  });

  it('节点上限打断时 exhausted=false', () => {
    const r = solve(new Bazaar(makeStage(500)), 5);
    expect(r.solved).toBe(false);
    expect(r.exhausted).toBe(false);
  });
});

describe('关卡生成', () => {
  it('同一关永远一样', () => {
    for (const n of [1, 2, 9, 10, 55, 200, 640, 999]) expect(makeStage(n)).toEqual(makeStage(n));
    expect(makeStage(7)).not.toEqual(makeStage(8));
    expect(stageSeed(5, 1)).toBe(stageSeed(5, 1));
    expect(stageSeed(5, 1)).not.toBe(stageSeed(5, 2));
  });

  it('前 5 关是教学：牌少、种类少、没有特殊牌；第 1 关 2 层 24 张', () => {
    const s1 = makeStage(1);
    expect(s1.tiles.length).toBe(24);
    expect(s1.layers).toBe(2);
    expect(s1.kinds.length).toBe(6);
    for (let n = 1; n <= 5; n++) {
      const s = makeStage(n);
      expect(s.tiles.length).toBeLessThanOrEqual(42);
      expect(s.kinds.length).toBeLessThanOrEqual(8);
      expect(s.maxTray).toBeLessThanOrEqual(3);
      expect(s.tiles.some((t) => t.hidden || t.ice || t.lock || t.gold || t.basket >= 0)).toBe(
        false,
      );
    }
  });

  it('1–100 关：牌数是 3 的倍数、每种也是；布局合法、左右对称；参考解确实能清空', () => {
    expect(MAX_STAGE).toBe(100);
    expect(ENDLESS_FROM).toBe(10);
    expect(CALIB.length).toBe(MAX_STAGE);
    let maxTiles = 0;
    let maxKinds = 0;
    let maxLayers = 0;
    const templates = new Set<string>();
    const first = { hidden: 0, basket: 0, ice: 0, lock: 0, gold: 0 };
    for (let n = 1; n <= MAX_STAGE; n++) {
      const s = makeStage(n);
      const tag = `stage ${n}`;
      expect(s.tiles.length % 3, tag).toBe(0);
      expect(s.tiles.length, tag).toBeGreaterThanOrEqual(24);
      expect(s.boss, tag).toBe(n % 10 === 0);
      expect(s.theme, tag).toBe(themeOf(n));
      expect(s.maxTray, tag).toBeLessThanOrEqual(6);
      expect(s.kinds.length, tag).toBeGreaterThanOrEqual(5);
      expect(s.kinds.length, tag).toBeLessThanOrEqual(KINDS_PER_THEME);
      expect(new Set(s.kinds).size, tag).toBe(s.kinds.length);
      const all = kindIds(s.theme);
      for (const k of s.kinds) expect(all, tag).toContain(k);
      const per = Array<number>(s.kinds.length).fill(0);
      const seen = new Set<string>();
      const stacks: number[][] = [];
      s.tiles.forEach((t, i) => {
        expect(t.id, tag).toBe(i);
        per[t.kind] = per[t.kind]! + 1;
        if (t.basket >= 0) {
          expect(t.basket, tag).toBeLessThan(s.baskets);
          (stacks[t.basket] ??= []).push(t.z);
          return;
        }
        expect(Number.isInteger(t.x) && t.x >= 0 && t.x <= BOARD_W - 2, tag).toBe(true);
        expect(Number.isInteger(t.y) && t.y >= 0 && t.y <= BOARD_H - 2, tag).toBe(true);
        seen.add(`${t.x},${t.y},${t.z}`);
      });
      for (const c of per) {
        expect(c, tag).toBeGreaterThan(0);
        expect(c % 3, tag).toBe(0);
      }
      for (const st of stacks)
        expect(
          st.slice().sort((a, b) => a - b),
          tag,
        ).toEqual(st.map((_, i) => i));
      // 同一层不重叠；左右镜像都在
      for (const a of s.tiles) {
        if (a.basket >= 0) continue;
        expect(seen.has(`${BOARD_W - 2 - a.x},${a.y},${a.z}`), tag).toBe(true);
        for (const b of s.tiles)
          if (b.id > a.id && b.basket < 0 && b.z === a.z) expect(overlap(a, b), tag).toBe(false);
      }
      expect(s.layers, tag).toBe(new Set(s.tiles.filter((t) => t.basket < 0).map((t) => t.z)).size);
      // 参考解
      expect(
        s.order.slice().sort((a, b) => a - b),
        tag,
      ).toEqual(s.tiles.map((t) => t.id));
      // 不带小怪和陷阱：照参考解原样拿，货槽峰值正好是 maxTray
      const g = new Bazaar(plainStage(n));
      let peak = 0;
      for (const id of s.order) {
        if (g.tile(id).ice) expect(g.take(id), tag).toEqual([{ t: 'crack', id }]);
        expect(g.canTake(id), tag).toBe(true);
        g.take(id);
        peak = Math.max(peak, g.tray.length);
      }
      expect(g.state, tag).toBe('won');
      expect(peak, tag).toBe(s.maxTray);
      // 带上小怪、Boss、陷阱也走得通
      expect(refCheck(s), tag).toBe(true);

      maxTiles = Math.max(maxTiles, s.tiles.length);
      maxKinds = Math.max(maxKinds, s.kinds.length);
      maxLayers = Math.max(maxLayers, s.layers);
      templates.add(s.template);
      if (!first.hidden && s.tiles.some((t) => t.hidden)) first.hidden = n;
      if (!first.basket && s.baskets) first.basket = n;
      if (!first.ice && s.tiles.some((t) => t.ice)) first.ice = n;
      if (!first.lock && s.tiles.some((t) => t.lock)) first.lock = n;
      if (!first.gold && s.tiles.some((t) => t.gold)) first.gold = n;
    }
    expect(maxTiles).toBeGreaterThanOrEqual(120);
    expect(maxKinds).toBeGreaterThanOrEqual(13);
    expect(maxLayers).toBeGreaterThanOrEqual(7);
    expect(templates.size).toBeGreaterThanOrEqual(20);
    // 特殊牌的出场关卡
    expect(first.hidden).toBeGreaterThanOrEqual(6);
    expect(first.gold).toBeGreaterThanOrEqual(8);
    expect(first.basket).toBeGreaterThanOrEqual(12);
    expect(first.ice).toBeGreaterThanOrEqual(18);
    expect(first.lock).toBeGreaterThanOrEqual(25);
    expect(first.hidden).toBeLessThan(12);
    expect(first.gold).toBeLessThan(12);
    expect(first.basket).toBeLessThan(20);
    expect(first.ice).toBeLessThan(30);
    expect(first.lock).toBeLessThan(45);
  }, 60000);

  it('模板 ≥ 20 个，都是 7×8、左右对称', () => {
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(20);
    expect(new Set(TEMPLATES.map((t) => t.name)).size).toBe(TEMPLATES.length);
    for (const t of TEMPLATES) {
      expect(t.rows.length, t.name).toBe(8);
      for (const r of t.rows) {
        expect(r.length, t.name).toBe(7);
        expect([...r].reverse().join(''), t.name).toBe(r);
      }
    }
  });

  it('主题 ≥ 10 个，每 10 关换一个，每个 16 种', () => {
    expect(THEMES.length).toBeGreaterThanOrEqual(10);
    expect(themeOf(1)).toBe('spice');
    expect(themeOf(10)).toBe('spice');
    expect(themeOf(11)).toBe('sweets');
    expect(themeOf(51)).toBe('festival');
    expect(themeOf(100)).toBe('pottery');
    expect(new Set(Array.from({ length: 100 }, (_, i) => themeOf(i + 1))).size).toBe(10);
    expect(kindIds('spice')[2]).toBe('spice_03');
    for (const th of THEMES) {
      expect(kindIds(th).length).toBe(16);
      expect(THEME_ITEMS[th].length).toBe(16);
      expect(new Set(THEME_ITEMS[th]).size).toBe(16);
    }
  });

  it('大关比前后的普通关牌多', () => {
    for (const n of [50, 200, 500, 900]) {
      expect(makeStage(n).tiles.length).toBeGreaterThan(makeStage(n - 1).tiles.length);
      expect(makeStage(n).tiles.length).toBeGreaterThan(makeStage(n + 1).tiles.length);
    }
  });
});

describe('无尽模式 Mela Rush', () => {
  it('同一个种子每一波都一样，不同种子不一样', () => {
    expect(makeEndless(42)).toEqual(makeEndless(42));
    expect(makeEndless(42)).toEqual(refill(42, 0));
    expect(refill(42, 5)).toEqual(refill(42, 5));
    expect(makeEndless(42).tiles).not.toEqual(makeEndless(43).tiles);
    const s = makeEndless(42);
    expect(s.endless).toEqual({ seed: 42, wave: 0 });
    expect(s.kinds).toEqual(kindIds(s.theme));
    expect(refill(42, 3).theme).toBe(s.theme);
  });

  it('每一波都是 3 的倍数、越来越大，参考解能清空', () => {
    for (const seed of [1, 99]) {
      let prev = 0;
      for (let w = 0; w < 14; w++) {
        const s = refill(seed, w);
        expect(s.tiles.length % 3).toBe(0);
        expect(s.tiles.length).toBeGreaterThanOrEqual(prev - 3);
        prev = s.tiles.length;
        const g = new Bazaar(s);
        playPath(g, s.order);
        expect(g.state).toBe('won');
      }
    }
  });

  it('清空一波自动补下一波：加分、牌 id 接着往后排', () => {
    const g = startEndless(7);
    const w0 = makeEndless(7);
    const w1 = refill(7, 1);
    let last: Ev[] = [];
    for (const id of w0.order) {
      if (g.tile(id).ice) g.take(id);
      last = g.take(id);
    }
    const wave = find(last, 'wave')!;
    expect(wave.wave).toBe(1);
    expect(wave.bonus).toBe(WAVE_BONUS);
    expect(wave.ids.length).toBe(w1.tiles.length);
    expect(wave.ids[0]).toBe(w0.tiles.length);
    expect(find(last, 'win')).toBeUndefined();
    expect(g.state).toBe('play');
    expect(g.wave).toBe(1);
    expect(g.remaining).toBe(w1.tiles.length);
    expect(g.kindId(wave.ids[0]!)).toBe(w1.kinds[w1.tiles[0]!.kind]);
    const before = g.score;
    playPath(
      g,
      w1.order.map((id) => id + w0.tiles.length),
    );
    expect(g.wave).toBe(2);
    expect(g.score).toBeGreaterThan(before + WAVE_BONUS * 2);
  });

  it('两边同种子、同操作 → 分数完全一样；存档读回来接着补波', () => {
    const play = (g: Bazaar, steps: number, rng = makeRng(5)) => {
      for (let i = 0; i < steps && g.state === 'play'; i++) g.take(botMove(g, rng));
      return g;
    };
    const a = play(startEndless(2024), 300);
    const b = play(startEndless(2024), 300);
    expect(a.score).toBe(b.score);
    expect(a.serialize()).toEqual(b.serialize());
    expect(a.wave).toBeGreaterThanOrEqual(2);

    const c = play(startEndless(11), 60);
    const d = Bazaar.restore(JSON.parse(JSON.stringify(c.serialize())), {
      refill: (w) => refill(11, w),
    });
    const r1 = makeRng(8);
    const r2 = makeRng(8);
    play(c, 200, r1);
    play(d, 200, r2);
    expect(d.serialize()).toEqual(c.serialize());
    expect(d.wave).toBeGreaterThan(0);
  });
});

describe('机器人', () => {
  it('同一个种子打出来一样', () => {
    const s = makeStage(123);
    expect(botPlay(s, 4).serialize()).toEqual(botPlay(s, 4).serialize());
  });

  it('不看盖布下面的牌：只在能点的牌里选', () => {
    const g = new Bazaar(makeStage(300));
    const rng = makeRng(1);
    for (let i = 0; i < 50 && g.state === 'play'; i++) {
      const id = botMove(g, rng);
      expect(g.canTake(id)).toBe(true);
      g.take(id);
    }
  });

  it('前 10 关基本一次过；前 60 关平均不超过 2 次、没有卡死的关', () => {
    const rows = botCampaign(60);
    expect(rows.length).toBe(60);
    expect(rows.every((r) => r.won)).toBe(true);
    const first10 = rows.slice(0, 10).reduce((s, r) => s + r.attempts, 0);
    expect(first10).toBeLessThanOrEqual(12);
    const avg = rows.reduce((s, r) => s + r.attempts, 0) / rows.length;
    expect(avg).toBeLessThan(2);
    expect(avg).toBeGreaterThan(1.05);
  });
});
