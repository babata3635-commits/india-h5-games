import { describe, expect, it } from 'vitest';
import { Bazaar, TRAY_CAP, type Ev, type StageDef, type TileDef } from '../src/logic/board';
import { botPlay } from '../src/logic/bot';
import { BOSSES, BOSS_IDS, MAX_STAGE, UNLOCK, introAt, scriptOf } from '../src/logic/foes';
import { kindIds, makeStage, refCheck } from '../src/logic/stage';
import { makeRng, mixSeed } from '../../_kit/src/td';

type Spec = Partial<TileDef> & { kind: number };
function stage(specs: Spec[], over: Partial<StageDef> = {}): StageDef {
  const tiles: TileDef[] = specs.map((s, id) => ({
    id,
    x: (id % 7) * 2,
    y: Math.floor(id / 7) * 2,
    z: 0,
    basket: -1,
    ...s,
  }));
  const kinds = Math.max(...tiles.map((t) => t.kind)) + 1;
  return {
    n: 12,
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
const flat = (kinds: number[], over: Partial<StageDef> = {}) =>
  stage(
    kinds.map((kind) => ({ kind })),
    over,
  );
const types = (ev: Ev[]) => ev.map((e) => e.t);
const find = <T extends Ev['t']>(ev: Ev[], t: T) =>
  ev.find((e) => e.t === t) as Extract<Ev, { t: T }> | undefined;

describe('小怪', () => {
  it('猴子蹲着的牌拿不了；点猴子它跳到别的牌上，赶三次才走并掉道具', () => {
    const g = new Bazaar(
      flat([0, 0, 0, 1, 1, 1], { foes: [{ kind: 'bandar', on: 0, life: 3, drop: 'shuffle' }] }),
    );
    expect(g.canTake(0)).toBe(false);
    expect(g.take(0)).toEqual([]);
    const a = g.shoo(0);
    const hop = find(a, 'hop')!;
    expect(hop.from).toBe(0);
    expect(g.canTake(0)).toBe(true);
    expect(g.canTake(hop.to)).toBe(false);
    g.shoo(0);
    const out = g.shoo(0);
    expect(find(out, 'foeOut')).toMatchObject({ why: 'shoo', loot: 'shuffle' });
    expect(find(out, 'loot')!.items).toEqual(['shuffle']);
    expect(g.bag.shuffle).toBe(1);
    expect(g.liveFoes()).toEqual([]);
  });

  it('猴子脚下的牌被吸铁石拿走了，它换一块蹲（不算赶）', () => {
    const g = new Bazaar(flat([0, 0, 0, 1, 1, 1], { foes: [{ kind: 'bandar', on: 1, life: 3 }] }));
    g.take(0);
    const ev = g.magnet();
    expect(find(ev, 'hop')).toBeTruthy();
    expect(g.foes[0]!.life).toBe(3);
  });

  it('乌鸦隔几步给露着的牌盖片叶子：看不见正面但照样能拿，过几步叶子掉了', () => {
    const g = new Bazaar(
      flat(
        Array.from({ length: 30 }, (_, i) => Math.floor(i / 3)),
        { foes: [{ kind: 'kauwa', every: 2, life: 3 }] },
      ),
    );
    g.take(0);
    const ev = g.take(1);
    const leaf = find(ev, 'leaf')!;
    expect(leaf.by).toBe('kauwa');
    const id = leaf.ids[0]!;
    expect(g.faceUp(id)).toBe(false);
    expect(g.canTake(id)).toBe(true);
    // 点乌鸦就飞走
    expect(find(g.shoo(0), 'foeOut')!.why).toBe('shoo');
    let gone = false;
    for (let i = 0; i < 12 && !gone; i++) {
      const free = g.freeTiles().find((x) => x !== id);
      if (free === undefined) break;
      gone = !!find(g.take(free), 'unleaf');
    }
    expect(gone || g.tile(id).where !== 'board').toBe(true);
  });

  it('老鼠钻进货槽占一格，点它回洞；它不会自己把货槽挤满', () => {
    const g = new Bazaar(
      flat([0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3], {
        foes: [{ kind: 'chuha', every: 1, stay: 5, life: 3, drop: 'magnet' }],
      }),
    );
    const ev = g.take(0);
    expect(find(ev, 'foeIn')).toMatchObject({ kind: 'chuha' });
    expect(g.mice()).toBe(1);
    expect(g.trayUsed).toBe(2);
    const away = g.shoo(0);
    expect(types(away)).toContain('away');
    expect(g.bag.magnet).toBe(1);
    expect(g.mice()).toBe(0);
    // 老鼠钻进来以后货槽至少还空两格
    for (let i = 0; i < 10 && g.state === 'play'; i++) {
      const f = g.freeTiles()[0];
      if (f === undefined) break;
      const ev = g.take(f);
      if (find(ev, 'foeIn') && g.state === 'play')
        expect(g.trayUsed).toBeLessThanOrEqual(TRAY_CAP - 2);
    }
  });

  it('山羊趴着的两块消够几组才让开；被它挡死时自己让开，不算输', () => {
    const g = new Bazaar(
      flat([0, 0, 0, 1, 1, 1, 2, 2, 2], {
        foes: [{ kind: 'bakri', on: 7, on2: 8, life: 2, drop: 'out' }],
      }),
    );
    expect(g.canTake(7)).toBe(false);
    expect(g.canShoo(0)).toBe(false);
    for (const id of [0, 1, 2]) g.take(id);
    expect(g.foes[0]!.state).toBe('here');
    const ev = [3, 4, 5].flatMap((id) => g.take(id));
    expect(find(ev, 'foeOut')).toMatchObject({ why: 'tired', loot: 'out' });
    expect(g.canTake(7)).toBe(true);
    // 挡死的情况
    const h = new Bazaar(flat([0, 0, 0], { foes: [{ kind: 'bakri', on: 0, on2: 1, life: 5 }] }));
    const e2 = h.take(2);
    expect(find(e2, 'foeOut')!.why).toBe('free');
    expect(h.state).toBe('play');
  });
});

describe('陷阱', () => {
  it('假货画成别的货，进货槽露真身；露出来几步后自己露馅', () => {
    const g = new Bazaar(stage([{ kind: 0, fake: 1 }, { kind: 0 }, { kind: 0 }, { kind: 1 }]));
    expect(g.faceKindId(0)).toBe(g.kinds[1]);
    expect(g.kindId(0)).toBe(g.kinds[0]);
    const ev = g.take(0);
    expect(find(ev, 'unfake')).toEqual({ t: 'unfake', id: 0, kind: 0 });
    const h = new Bazaar(
      stage([
        { kind: 0, fake: 1 },
        { kind: 0 },
        { kind: 0 },
        ...Array.from({ length: 12 }, (_, i) => ({ kind: 1 + Math.floor(i / 3) })),
      ]),
    );
    let seen = false;
    for (let i = 3; i <= 14 && !seen && h.state === 'play'; i++) seen = !!find(h.take(i), 'unfake');
    expect(seen).toBe(true);
  });

  it('铁链：拿一块另一块跟着进货槽', () => {
    const g = new Bazaar(
      stage([
        { kind: 0, chain: 3 },
        { kind: 0 },
        { kind: 0 },
        { kind: 1, chain: 0 },
        { kind: 1 },
        { kind: 1 },
      ]),
    );
    const ev = g.take(0);
    const moves = ev.filter((e) => e.t === 'move');
    expect(moves.map((e) => (e as { id: number }).id)).toEqual([0, 3]);
    expect((moves[1] as { pulled?: boolean }).pulled).toBe(true);
    expect(g.tray.length).toBe(2);
  });

  it('鞭炮露出来几步不拿就炸，熏黑旁边的牌', () => {
    const g = new Bazaar(
      stage([
        { kind: 0, fuse: 2, x: 4, y: 0 },
        { kind: 1, x: 2, y: 0 },
        { kind: 1, x: 6, y: 0 },
        { kind: 1, x: 10, y: 4 },
        { kind: 0, x: 12, y: 8 },
        { kind: 0, x: 12, y: 12 },
      ]),
    );
    g.take(3);
    const ev = g.take(4);
    const b = find(ev, 'boom')!;
    expect(b.id).toBe(0);
    expect(b.ids.sort()).toEqual([1, 2]);
    expect(g.faceUp(1)).toBe(false);
  });
});

describe('Boss', () => {
  it('第 10、20…100 关都有 Boss，十个各不相同；第 50 关两阶段，第 100 关三阶段', () => {
    const ids = new Set<string>();
    for (let n = 10; n <= MAX_STAGE; n += 10) {
      const s = makeStage(n);
      expect(s.villain, `stage ${n}`).toBeTruthy();
      ids.add(s.villain!.id);
    }
    expect(ids.size).toBe(10);
    expect([...ids].sort()).toEqual([...BOSS_IDS].sort());
    expect(BOSSES[50]!.phases.length).toBe(2);
    expect(BOSSES[100]!.phases.length).toBe(3);
    for (let n = 1; n <= MAX_STAGE; n++) if (n % 10) expect(makeStage(n).villain).toBeUndefined();
  });

  it('Boss 按步数出招，消一组掉血，打到下一阶段换招并掉道具', () => {
    const def = BOSSES[100]!;
    const kinds = Array.from({ length: 36 }, (_, i) => i % 12);
    const g = new Bazaar(flat(kinds, { n: 100, villain: def, boss: true }));
    expect(g.boss!.max).toBe(12);
    const all: Ev[] = [];
    // 一组一组拿：每组三张同类
    for (let k = 0; k < 12 && g.state === 'play'; k++) {
      for (const id of g.tiles.filter((t) => t.kind === k).map((t) => t.id)) {
        if (g.tile(id).where !== 'board' && g.tile(id).where !== 'tokri') continue;
        while (g.state === 'play' && !g.canTake(id)) {
          const f = g.sitter(id) ?? g.liveFoes().find((x) => g.canShoo(x.uid));
          if (!f || !g.canShoo(f.uid)) break;
          all.push(...g.shoo(f.uid));
        }
        if (g.canTake(id)) all.push(...g.take(id));
      }
    }
    expect(all.some((e) => e.t === 'skill')).toBe(true);
    expect(all.filter((e) => e.t === 'hit').length).toBeGreaterThan(0);
    const phases = all.filter((e) => e.t === 'phase') as Extract<Ev, { t: 'phase' }>[];
    expect(phases.map((p) => p.phase)).toEqual([1, 2]);
    expect(phases[0]!.loot).toEqual(['magnet', 'lantern']);
  });

  it('灯笼照出盖布、叶子、假货并赶走黑夜；笼子关走小怪、Boss 停 10 步', () => {
    const g = new Bazaar(
      stage(
        [
          { kind: 0, fake: 1 },
          { kind: 0 },
          { kind: 0 },
          { kind: 1, x: 0, y: 2, z: 1 },
          { kind: 1, hidden: true, x: 1, y: 3, z: 0 },
          { kind: 1, x: 12, y: 12 },
        ].map((t, id) => ({ x: id * 2, y: 0, ...t })),
        {
          foes: [{ kind: 'bandar', on: 1 }],
          villain: BOSSES[10],
        },
      ),
    );
    expect(g.canLantern()).toBe(true);
    const ev = g.lantern();
    expect(find(ev, 'unfake')).toBeTruthy();
    expect(g.tile(4).hidden).toBe(false);
    expect(g.canCage()).toBe(true);
    const c = find(g.cage(), 'cage')!;
    expect(c.uids).toEqual([0]);
    expect(c.stun).toBe(10);
    expect(g.liveFoes()).toEqual([]);
  });
});

describe('100 关剧本', () => {
  it('新东西按顺序出场：教学关里一定有它', () => {
    for (const [f, n] of Object.entries(UNLOCK)) {
      expect(introAt(n)).toBe(f);
      const s = makeStage(n);
      const has =
        f === 'nakli'
          ? s.tiles.some((t) => t.fake !== undefined)
          : f === 'chain'
            ? s.tiles.some((t) => t.chain !== undefined)
            : f === 'fuse'
              ? s.tiles.some((t) => t.fuse)
              : (s.foes ?? []).some((x) => x.kind === f);
      expect(has, `${f} @ ${n}`).toBe(true);
      // 解锁之前不出现
      const sc = scriptOf(n - 1, makeRng(mixSeed(n - 1, 0x5c12)));
      expect(sc.foes.some((x) => x.kind === f)).toBe(false);
    }
    for (let n = 1; n <= 6; n++) {
      const s = makeStage(n);
      expect(s.foes ?? []).toEqual([]);
    }
  });

  it('每一关带着小怪和 Boss 都走得通；第 51 关起是第二章', () => {
    for (let n = 1; n <= MAX_STAGE; n++) {
      const s = makeStage(n);
      expect(refCheck(s), `stage ${n}`).toBe(true);
      expect(s.chapter).toBe(n >= 51 ? 2 : 1);
      if (n > 6 && n % 10)
        expect(
          !!s.foes?.length ||
            s.tiles.some((t) => t.fake !== undefined || t.chain !== undefined || t.fuse),
          `stage ${n} has something`,
        ).toBe(true);
    }
  });

  it('存档读回来：小怪、Boss、陷阱、战利品都一样，接着打结果一样', () => {
    const s = makeStage(100);
    const a = new Bazaar(s, { seed: 3 });
    const rng = makeRng(4);
    for (let i = 0; i < 25 && a.state === 'play'; i++) {
      const f = a.liveFoes().find((x) => a.canShoo(x.uid));
      if (f && rng.next() < 0.3) a.shoo(f.uid);
      else {
        const id = a.freeTiles()[0];
        if (id === undefined) break;
        a.take(id);
      }
    }
    const b = Bazaar.restore(JSON.parse(JSON.stringify(a.serialize())));
    expect(b.serialize()).toEqual(a.serialize());
    const id = a.freeTiles()[0]!;
    expect(b.take(id)).toEqual(a.take(id));
  });

  it('老存档（没有小怪字段）也读得回来', () => {
    const g = new Bazaar(flat([0, 0, 0, 1, 1, 1]));
    const save = g.serialize() as unknown as Record<string, unknown>;
    for (const k of ['foes', 'boss', 'bag', 'ticks', 'dark', 'darkSeed', 'fseed']) delete save[k];
    (save.tiles as number[][]).forEach((r) => r.splice(9));
    const b = Bazaar.restore(save as never);
    expect(b.tile(0).fake).toBe(-1);
    expect(b.bag.magnet).toBe(0);
    b.take(0);
    expect(b.tray).toEqual([0]);
  });

  it('机器人能打过第 100 关（多试几次）', () => {
    const s = makeStage(100);
    let won = false;
    for (let i = 0; i < 40 && !won; i++) won = botPlay(s, mixSeed(100, i)).state === 'won';
    expect(won).toBe(true);
  });
});
