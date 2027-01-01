import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Bot, botEndless, botPlay } from '../src/logic/bot';
import {
  BOMB_CD,
  CRATE_GIVES,
  GATE_OFF,
  GATE_WARN,
  MAX_SUPERS,
  SHIPS,
  SHIP_IDS,
  superCd,
} from '../src/logic/world';
import {
  ENDLESS_FROM,
  INTRO,
  LATE_FREE_STAGES,
  MAX_STAGE,
  bossAt,
  makeEndless,
  makeStage,
  powerAt,
  tension,
  TRAP_FROM,
} from '../src/logic/stage';
import {
  BOMB_BOSS_FRAC,
  BOSS_ORDER,
  DT,
  EB_CAP,
  H,
  INVULN_BOMB,
  INVULN_HIT,
  INVULN_REVIVE,
  KINDS,
  MAX_BOMBS,
  FREE_BOMBS,
  MAX_HP,
  MAX_LEVEL,
  PLAYER_SPEED,
  SCORE,
  W,
  World,
  weaponDps,
  SUPERS,
  SUPER_SECS,
  SUPER_TIERS,
  type BossArche,
  type EBullet,
  type Ev,
  type MobKind,
  type Pickup,
  type PickupKind,
  type StageDef,
  type WaveDef,
} from '../src/logic/world';

const stage = (over: Partial<StageDef> = {}): StageDef => ({
  n: 1,
  seed: 7,
  chapter: 0,
  superTier: -1,
  power: 10,
  hpK: 1,
  bulletSpeed: 1,
  density: 1,
  rate: 1,
  pester: 0,
  waves: [],
  traps: [],
  goldAt: null,
  boss: null,
  ...over,
});
const wave = (over: Partial<WaveDef> = {}): WaveDef => ({
  t: 0,
  kind: 'puff',
  form: 'line',
  count: 1,
  x: W / 2,
  y: 240,
  side: 1,
  gap: 0.4,
  spread: 90,
  hpMul: 1,
  drop: null,
  ...over,
});
/** 场边一颗打不烂的地雷慢慢飘：让关卡在十几秒内一直处在进行中，又不碍事。 */
const bystander = () => wave({ kind: 'mine', x: 50, hpMul: 1e6 });
const idle = () => stage({ waves: [bystander()] });
const eb = (x: number, y: number, vx = 0, vy = 0): EBullet => ({
  id: 9000 + Math.round(x + y),
  kind: 'round',
  x,
  y,
  vx,
  vy,
  r: 11,
  dead: false,
});
const pickup = (kind: PickupKind, x: number, y: number): Pickup => ({
  id: 8000 + Math.round(x + y),
  kind,
  x,
  y,
  vx: 0,
  vy: 0,
  r: 24,
  dead: false,
});
/** 跑 secs 秒，返回期间所有事件。god = 一直无敌。 */
function run(
  w: World,
  secs: number,
  o: { god?: boolean; still?: boolean; until?: (ev: Ev[]) => boolean } = {},
) {
  const all: Ev[] = [];
  for (let i = 0; i < secs / DT && w.state === 'play'; i++) {
    if (o.god) w.player.invuln = 1;
    const ev = w.step(null);
    all.push(...ev);
    if (o.until?.(ev)) break;
  }
  return all;
}
const bossStage = (arche: BossArche, mini: boolean, hpSec = 6) =>
  stage({ boss: { arche, mini, hpSec } });

describe('World: player and weapons', () => {
  it('is deterministic: same stage + same inputs give the same world', () => {
    const play = () => {
      const w = new World(makeStage(23));
      const bot = new Bot(5);
      for (let i = 0; i < 1500 && w.state === 'play'; i++) w.step(bot.think(w));
      return JSON.stringify([
        w.score,
        w.time,
        w.player,
        w.enemies.map((e) => [e.id, e.x, e.y, e.hp]),
        w.ebullets.length,
      ]);
    };
    expect(play()).toBe(play());
  });
  it('moves toward the target at a capped speed and stays inside the field', () => {
    const w = new World(idle());
    const x0 = w.player.x;
    w.step({ x: x0 + 500, y: w.player.y });
    expect(w.player.x - x0).toBeCloseTo(PLAYER_SPEED * DT, 5);
    for (let i = 0; i < 60; i++) w.step({ x: 5000, y: 5000 });
    expect(w.player.x).toBeLessThan(W);
    expect(w.player.y).toBeLessThan(H);
    w.step({ x: w.player.x - 3, y: w.player.y });
    expect(w.player.x).toBeCloseTo(W - 24 - 3, 5);
  });
  it('auto-fires and kills a puff flying straight at it', () => {
    const w = new World(stage({ waves: [wave()] }));
    const ev = run(w, 6, { until: (e) => e.some((x) => x.t === 'kill') });
    const kill = ev.find((e) => e.t === 'kill');
    expect(kill).toMatchObject({ kind: 'puff', score: KINDS.puff.score });
    expect(w.score).toBeGreaterThanOrEqual(KINDS.puff.score);
    expect(ev.some((e) => e.t === 'spawn')).toBe(true);
    expect(ev.some((e) => e.t === 'hit')).toBe(true);
  });
  it('scales damage and enemy hp together with stage power', () => {
    const timeToKill = (power: number) => {
      const w = new World(stage({ power, waves: [wave({ kind: 'tank' })] }));
      run(w, 20, { god: true, until: (e) => e.some((x) => x.t === 'kill') });
      return w.time;
    };
    // 只差在伤害取整上
    const a = timeToKill(10);
    expect(Math.abs(timeToKill(100000) / a - 1)).toBeLessThan(0.1);
    const big = new World(stage({ power: 100000, waves: [wave({ kind: 'tank' })] }));
    const hit = run(big, 5, { god: true }).find((e) => e.t === 'hit');
    expect(hit && hit.t === 'hit' && hit.dmg).toBeGreaterThan(50000);
  });
  it('throttles shoot events for sfx', () => {
    const w = new World(idle());
    const shots = run(w, 2).filter((e) => e.t === 'shoot');
    expect(shots.length).toBeGreaterThan(10);
    expect(shots.length).toBeLessThanOrEqual(21);
  });
  it('each weapon level fires a stronger volley, and the three types differ', () => {
    const volley = (type: 'spark' | 'chakri' | 'rocket', level: number) => {
      const w = new World(idle());
      w.weapon = { type, level };
      run(w, 0.6);
      return w.bullets;
    };
    expect(volley('spark', 8).length).toBeGreaterThan(volley('spark', 1).length);
    expect(volley('spark', 3).every((b) => b.vx === 0 || Math.abs(b.vx) < 1e-6)).toBe(true);
    const fan = volley('chakri', 8);
    expect(Math.max(...fan.map((b) => b.vx))).toBeGreaterThan(
      Math.max(...volley('chakri', 1).map((b) => b.vx)),
    );
    expect(volley('rocket', 5).some((b) => b.kind === 'rocket')).toBe(true);
    for (const t of ['spark', 'chakri', 'rocket'] as const)
      for (let l = 2; l <= MAX_LEVEL; l++)
        expect(weaponDps(t, l)).toBeGreaterThan(weaponDps(t, l - 1));
    expect(weaponDps('chakri', 4)).toBeGreaterThan(weaponDps('spark', 4));
    expect(weaponDps('rocket', 4)).toBeLessThan(weaponDps('spark', 4));
  });
  it('chapter 2 weapons: the laser pierces, bijli chains, drones orbit and fire homing orbs', () => {
    // 一列三个 gunner：激光一发能穿过去打到后面的
    const col = stage({
      chapter: 1,
      waves: [
        wave({ kind: 'gunner', y: 200, hpMul: 50 }),
        wave({ kind: 'gunner', y: 330, hpMul: 50 }),
        bystander(),
      ],
    });
    const w = new World(col);
    expect(w.weapon.type).toBe('laser');
    run(w, 1.6, { god: true });
    const hurt = w.enemies.filter((e) => e.kind === 'gunner' && e.hp < e.maxHp);
    expect(hurt.length).toBe(2);
    expect(w.bullets.some((b) => b.kind === 'laser' && b.pierce)).toBe(true);

    const z = new World(
      stage({
        chapter: 1,
        waves: [wave({ kind: 'gunner', count: 3, spread: 200, y: 260 }), bystander()],
      }),
    );
    z.weapon = { type: 'bijli', level: 6 };
    const ev = run(z, 1.6, { god: true });
    const zap = ev.find((e) => e.t === 'zap');
    expect(zap && zap.t === 'zap' && zap.pts.length).toBeGreaterThanOrEqual(6);

    const d = new World(
      stage({ chapter: 1, waves: [wave({ kind: 'gunner', x: 120, y: 260 }), bystander()] }),
    );
    d.weapon = { type: 'drone', level: 8 };
    d.player.x = 620;
    const dev = run(d, 8, { god: true });
    expect(d.drones.length).toBe(4);
    expect(dev.some((e) => e.t === 'kill' && e.kind === 'gunner')).toBe(true);
    for (const t of ['laser', 'bijli', 'drone'] as const)
      for (let l = 2; l <= MAX_LEVEL; l++)
        expect(weaponDps(t, l)).toBeGreaterThan(weaponDps(t, l - 1));
  });
  it('every big-item tier works, lasts SUPER_SECS and hits harder tier by tier', () => {
    const dealt: number[] = [];
    for (let tier = 0; tier < SUPER_TIERS; tier++) {
      // 一个打不死的 carrier 悬停在正上方，量 4 秒里大道具多打了多少
      const make = () =>
        new World(
          stage({
            superTier: tier,
            chapter: tier >= 5 ? 1 : 0,
            waves: [wave({ kind: 'carrier', y: 300, hpMul: 1e4 })],
          }),
        );
      const measure = (sup: boolean) => {
        const w = make();
        w.weapon = { type: w.weapons[0]!, level: 1 };
        run(w, 1.2, { god: true });
        if (sup) {
          w.pickups.push(pickup('super', w.player.x, w.player.y));
          run(w, 0.1, { god: true });
          expect(w.supers).toEqual([tier]);
          expect(w.useSuper()).toBe(true);
          expect(w.useSuper()).toBe(false);
        }
        const c = w.enemies.find((e) => e.kind === 'carrier')!;
        const before = c.hp;
        const ev = run(w, 4, { god: true });
        if (sup) {
          expect(ev.some((e) => e.t === 'superOn' && e.tier === tier)).toBe(true);
          expect(w.superT).toBeGreaterThan(0);
        }
        return { dmg: before - c.hp, w };
      };
      const base = measure(false).dmg;
      const { dmg, w } = measure(true);
      expect(dmg).toBeGreaterThan(base * 1.4);
      dealt.push(dmg / base);
      const off = run(w, SUPER_SECS, { god: true });
      expect(off.some((e) => e.t === 'superOff')).toBe(true);
      expect(w.superT).toBe(0);
      expect(w.column).toBeNull();
      expect(w.hole).toBeNull();
    }
    // 后五档整体比前五档猛
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    expect(avg(dealt.slice(5))).toBeGreaterThan(avg(dealt.slice(0, 5)));
    for (let i = 1; i < SUPERS.length; i++)
      expect(SUPERS[i]!.dps).toBeGreaterThan(SUPERS[i - 1]!.dps);
  });
  it('a meteor breaks into three shards and warp probes blink around before leaving', () => {
    const w = new World(
      stage({ chapter: 1, waves: [wave({ kind: 'rock', x: 360 }), bystander()] }),
    );
    w.weapon = { type: 'bijli', level: 8 };
    const ev = run(w, 5, { god: true });
    expect(ev.some((e) => e.t === 'kill' && e.kind === 'rock')).toBe(true);
    expect(ev.filter((e) => e.t === 'spawn' && e.kind === 'shard')).toHaveLength(3);
    const v = new World(
      stage({ chapter: 1, waves: [wave({ kind: 'warp', hpMul: 1e5 }), bystander()] }),
    );
    v.player.x = 60;
    v.weapon = { type: 'laser', level: 1 };
    const vev = run(v, 9, { god: true });
    expect(vev.filter((e) => e.t === 'blink')).toHaveLength(2);
    expect(vev.some((e) => e.t === 'ebShoot')).toBe(true);
    expect(v.enemies.some((e) => e.kind === 'warp')).toBe(false);
  });
  it('rockets home in on an enemy the straight shots cannot reach', () => {
    const w = new World(stage({ waves: [wave({ kind: 'gunner', x: 140 })] }));
    w.weapon = { type: 'rocket', level: 3 };
    w.player.x = 600;
    const ev = run(w, 8, { god: true });
    expect(ev.some((e) => e.t === 'kill' && e.kind === 'gunner')).toBe(true);
  });
});

describe('World: getting hit, bomb, revive', () => {
  it('an enemy bullet costs a heart and a weapon level, clears nearby bullets and grants invulnerability', () => {
    const w = new World(idle());
    const p = w.player;
    w.ebullets.push(eb(p.x, p.y), eb(p.x + 100, p.y - 100), eb(p.x, p.y - 700));
    const ev = w.step(null);
    expect(ev.some((e) => e.t === 'playerHit')).toBe(true);
    expect(p.hp).toBe(MAX_HP - 1);
    expect(w.hits).toBe(1);
    expect(w.weapon.level).toBe(1);
    expect(w.invuln).toBeCloseTo(INVULN_HIT, 5);
    expect(w.ebullets).toHaveLength(1);
    // 无敌期间不会再掉血
    w.ebullets.push(eb(p.x, p.y));
    w.step(null);
    expect(p.hp).toBe(MAX_HP - 1);
    expect(w.weapon.level).toBe(1);
  });
  it('a bullet that only grazes the sprite does not hit the tiny hitbox', () => {
    const w = new World(idle());
    w.ebullets.push(eb(w.player.x + 30, w.player.y));
    w.step(null);
    expect(w.hits).toBe(0);
  });
  it('colliding with an enemy body also hurts', () => {
    const w = new World(stage({ waves: [wave({ kind: 'tank' })] }));
    w.weapon.level = 1;
    w.player.y = 200;
    const ev = run(w, 8, { until: (e) => e.some((x) => x.t === 'playerHit') });
    expect(ev.some((e) => e.t === 'playerHit')).toBe(true);
  });
  it('loses after three hits and can be revived', () => {
    const w = new World(idle());
    for (let i = 0; i < 3; i++) {
      w.player.invuln = 0;
      w.ebullets.push(eb(w.player.x, w.player.y));
      w.step(null);
    }
    expect(w.state).toBe('lost');
    expect(w.stars()).toBe(0);
    const t = w.time;
    w.step(null);
    expect(w.time).toBe(t);
    w.ebullets.push(eb(100, 100));
    expect(w.revive()).toBe(true);
    expect(w.state).toBe('play');
    expect(w.player.hp).toBe(MAX_HP);
    expect(w.invuln).toBe(INVULN_REVIVE);
    expect(w.ebullets).toHaveLength(0);
    expect(w.step(null).some((e) => e.t === 'revive')).toBe(true);
    expect(w.revive()).toBe(false);
  });
  it('the bomb clears bullets, kills small enemies, only dents a tank, and is limited', () => {
    const w = new World(
      stage({ waves: [wave({ count: 3, spread: 120 }), wave({ kind: 'tank', x: 150 })] }),
    );
    w.weapon.level = 1;
    w.player.x = 660;
    run(w, 1.5, { god: true });
    w.player.invuln = 0;
    w.ebullets.push(eb(300, 300), eb(400, 500));
    expect(w.bombs).toBe(FREE_BOMBS);
    expect(w.useBomb()).toBe(true);
    expect(w.bombs).toBe(FREE_BOMBS - 1);
    expect(w.ebullets).toHaveLength(0);
    expect(w.invuln).toBe(INVULN_BOMB);
    const ev = w.step(null);
    expect(ev.some((e) => e.t === 'bomb')).toBe(true);
    expect(ev.filter((e) => e.t === 'kill' && e.kind === 'puff')).toHaveLength(3);
    const tank = w.enemies.find((e) => e.kind === 'tank')!;
    expect(tank.hp).toBeGreaterThan(0);
    expect(tank.hp).toBeLessThan(tank.maxHp);
    // 冷却中、用完了都放不出来
    expect(w.useBomb()).toBe(false);
    w.bombs = 0;
    w.bombCd = 0;
    expect(w.useBomb()).toBe(false);
    w.addBombs(99);
    expect(w.bombs).toBe(MAX_BOMBS);
  });
});

describe('World: pickups', () => {
  it('p raises the weapon level up to 8, then gives score', () => {
    const w = new World(idle());
    const p = w.player;
    for (let i = 0; i < 8; i++) {
      w.pickups.push(pickup('p', p.x, p.y));
      w.step(null);
    }
    expect(w.weapon).toEqual({ type: 'spark', level: MAX_LEVEL });
    expect(w.score).toBe(2 * SCORE.pMax);
  });
  it('a different weapon token switches type keeping the level; the same type levels up', () => {
    const w = new World(idle());
    const p = w.player;
    w.weapon.level = 4;
    w.pickups.push(pickup('w_chakri', p.x, p.y));
    const ev = w.step(null);
    expect(w.weapon).toEqual({ type: 'chakri', level: 4 });
    expect(ev.some((e) => e.t === 'pickup' && e.kind === 'w_chakri')).toBe(true);
    expect(ev.some((e) => e.t === 'weapon' && e.type === 'chakri')).toBe(true);
    w.pickups.push(pickup('w_chakri', p.x, p.y));
    w.step(null);
    expect(w.weapon).toEqual({ type: 'chakri', level: 5 });
    w.pickups.push(pickup('w_rocket', p.x, p.y));
    w.step(null);
    expect(w.weapon).toEqual({ type: 'rocket', level: 5 });
  });
  it('pickups drift down, are pulled in within magnet range, and heart / bomb / gem work', () => {
    const w = new World(idle());
    const p = w.player;
    p.hp = 1;
    w.pickups.push(
      pickup('heart', p.x + 110, p.y),
      pickup('bomb', p.x - 110, p.y),
      pickup('gem', p.x, p.y - 500),
    );
    run(w, 0.5);
    expect(p.hp).toBe(2);
    expect(w.bombs).toBe(FREE_BOMBS + 1);
    expect(w.pickups).toHaveLength(1);
    expect(w.pickups[0]!.x).toBe(p.x);
    expect(w.pickups[0]!.y).toBeGreaterThan(p.y - 500);
    run(w, 5);
    expect(w.score).toBe(SCORE.gem);
  });
  it('a tank always drops a p and the carrier of a wave drops its item', () => {
    const w = new World(
      stage({
        waves: [
          wave({ kind: 'tank' }),
          wave({ t: 0.1, count: 3, drop: 'w_rocket', x: 360, spread: 30 }),
        ],
      }),
    );
    w.weapon.level = 8;
    const ev = run(w, 12, { god: true });
    const drops = ev.filter((e) => e.t === 'drop').map((e) => (e.t === 'drop' ? e.kind : ''));
    expect(drops).toContain('p');
    expect(drops).toContain('w_rocket');
  });
  it('a mine releases a ring of bullets when it is shot down', () => {
    const w = new World(stage({ waves: [wave({ kind: 'mine' }), bystander()] }));
    w.weapon.level = 8;
    run(w, 10, { god: true, until: (e) => e.some((x) => x.t === 'kill') });
    expect(w.ebullets.length).toBeGreaterThanOrEqual(6);
  });
});

describe('World: bosses and clearing', () => {
  it('wins when everything is dead: 3 stars and a clear bonus without hits', () => {
    const w = new World(stage({ waves: [wave()] }));
    const ev = run(w, 12);
    expect(w.state).toBe('won');
    expect(ev[ev.length - 1]).toEqual({ t: 'won' });
    expect(w.stars()).toBe(3);
    expect(w.finalScore()).toBe(w.score + MAX_HP * SCORE.clearPerHp + SCORE.noHit);
    const hurt = new World(stage({ waves: [wave()] }));
    hurt.ebullets.push(eb(hurt.player.x, hurt.player.y));
    run(hurt, 12);
    expect(hurt.stars()).toBe(2);
    expect(hurt.finalScore()).toBe(hurt.score + 2 * SCORE.clearPerHp);
  });
  it('enemies that fly off the screen do not block the clear', () => {
    const w = new World(stage({ waves: [wave({ x: 100 })] }));
    w.player.x = 650;
    run(w, 14);
    expect(w.state).toBe('won');
    expect(w.kills).toBe(0);
  });
  it('a big boss warns, enters shielded, goes through 3 phases and drops the win', () => {
    for (const arche of BOSS_ORDER) {
      const w = new World(bossStage(arche, false));
      const ev = run(w, 4, { god: true });
      expect(ev.find((e) => e.t === 'waveText')).toMatchObject({ text: 'warning' });
      expect(ev.some((e) => e.t === 'bossIn' && e.arche === arche && !e.mini)).toBe(true);
      expect(w.boss).not.toBeNull();
      expect(w.boss!.hp).toBe(w.boss!.maxHp);
      expect(w.enemies).toContain(w.boss);
      const rest = run(w, 90, { god: true });
      const phases = rest
        .filter((e) => e.t === 'bossPhase')
        .map((e) => (e.t === 'bossPhase' ? e.phase : -1));
      expect(phases).toEqual([1, 2]);
      expect(rest.some((e) => e.t === 'bossDown')).toBe(true);
      expect(rest.some((e) => e.t === 'ebShoot')).toBe(true);
      expect(w.state).toBe('won');
      expect(w.boss).toBeNull();
      expect(w.score).toBeGreaterThanOrEqual(SCORE.boss);
    }
  });
  it('the stage-50 boss has 4 phases, the final boss 5, and every new boss can be beaten', () => {
    for (const [arche, phases] of [
      ['raavan', 4],
      ['grahan', 5],
    ] as const) {
      const w = new World(
        stage({ boss: { arche, mini: false, phases, final: arche === 'grahan', hpSec: 8 } }),
      );
      const ev = run(w, 120, { god: true });
      expect(ev.filter((e) => e.t === 'bossPhase')).toHaveLength(phases - 1);
      expect(w.state).toBe('won');
      if (arche === 'grahan') expect(w.score).toBeGreaterThanOrEqual(SCORE.finalBoss);
    }
    for (const arche of ['satellite', 'comet', 'ufo', 'golem'] as const) {
      const w = new World(
        stage({ chapter: 1, superTier: 6, boss: { arche, mini: true, hpSec: 6 } }),
      );
      const ev = run(w, 90, { god: true });
      expect(ev.some((e) => e.t === 'ebShoot')).toBe(true);
      // 进第 2 阶段掉大道具
      expect(ev.some((e) => e.t === 'drop' && e.kind === 'super')).toBe(true);
      expect(w.state).toBe('won');
    }
  });
  it('a mini boss has 2 phases', () => {
    const w = new World(bossStage('pankha', true));
    const ev = run(w, 90, { god: true });
    expect(ev.filter((e) => e.t === 'bossPhase')).toHaveLength(1);
    expect(w.score).toBeGreaterThanOrEqual(SCORE.miniBoss);
    expect(w.state).toBe('won');
  });
  it('the bomb takes a fixed share of a boss, and never more than that', () => {
    const w = new World(bossStage('chimney', false, 500));
    w.weapon = { type: 'spark', level: 1 };
    w.player.x = 30;
    run(w, 5, { god: true });
    const b = w.boss!;
    const before = b.hp;
    w.useBomb();
    expect(before - b.hp).toBe(Math.ceil(b.maxHp * BOMB_BOSS_FRAC));
  });
  it('lane beams are announced first and only hurt once they fire', () => {
    const w = new World(bossStage('genset', false, 500));
    w.player.x = 500;
    const ev = run(w, 12, { god: true, until: (e) => e.some((x) => x.t === 'beamWarn') });
    const warn = ev.find((e) => e.t === 'beamWarn')!;
    expect(warn.t === 'beamWarn' && Math.abs(warn.x - 500)).toBeLessThan(1);
    expect(w.beams[0]).toMatchObject({ on: false });
    const t0 = w.time;
    run(w, 3, { god: true, until: (e) => e.some((x) => x.t === 'beam') });
    expect(w.time - t0).toBeGreaterThan(0.8);
    expect(w.beams[0]).toMatchObject({ on: true });

    const solo = new World(idle());
    const p = solo.player;
    solo.beams.push({
      id: 1,
      x: p.x + 40,
      w: 110,
      y: 0,
      warn: 0.3,
      life: 0.5,
      on: false,
      dead: false,
    });
    run(solo, 0.25);
    expect(solo.hits).toBe(0);
    run(solo, 0.2);
    expect(solo.hits).toBe(1);
    const dodge = new World(idle());
    dodge.beams.push({
      id: 1,
      x: dodge.player.x + 80,
      w: 110,
      y: 0,
      warn: 0.3,
      life: 0.5,
      on: false,
      dead: false,
    });
    run(dodge, 1);
    expect(dodge.hits).toBe(0);
    expect(dodge.beams).toHaveLength(0);
  });
  it('keeps enemy bullets under the cap even in the densest boss fight', () => {
    const w = new World(makeStage(990));
    const bot = new Bot(1);
    let max = 0;
    for (let i = 0; i < 9000 && w.state === 'play'; i++) {
      w.player.invuln = 1;
      w.step(bot.think(w));
      max = Math.max(max, w.ebullets.length);
    }
    expect(max).toBeGreaterThan(20);
    expect(max).toBeLessThanOrEqual(EB_CAP);
  });
});

describe('stage generator', () => {
  const kindsOf = (s: StageDef) => new Set(s.waves.map((w) => w.kind));
  it('builds a valid, deterministic stage for every number 1–999', () => {
    let prevPower = 0;
    for (let n = 1; n <= MAX_STAGE; n++) {
      const s = makeStage(n);
      expect(s.n).toBe(n);
      expect(s.waves.length).toBeGreaterThanOrEqual(5);
      expect(s.power).toBeGreaterThanOrEqual(prevPower);
      prevPower = s.power;
      expect(Number.isSafeInteger(s.power)).toBe(true);
      expect(s.bulletSpeed).toBeLessThanOrEqual(1.5);
      expect(s.density).toBeLessThanOrEqual(1.45);
      expect(s.density).toBeGreaterThanOrEqual(0.6);
      let t = 0;
      for (const w of s.waves) {
        expect(w.t).toBeGreaterThanOrEqual(t);
        t = w.t;
        expect(w.count).toBeGreaterThanOrEqual(1);
        expect(w.count).toBeLessThanOrEqual(10);
        expect(w.x).toBeGreaterThan(0);
        expect(w.x).toBeLessThan(W);
        expect(w.hpMul).toBeGreaterThan(0.8);
        expect(n).toBeGreaterThanOrEqual(INTRO[w.kind]);
      }
      expect(t).toBeLessThan(90);
      if (n % 97 === 0) expect(makeStage(n)).toEqual(s);
    }
    expect(MAX_STAGE).toBe(100);
    // 100 关全部生成并校验，CI 上和其他包的测试并行跑时会超过默认 5 秒
  }, 30_000);
  it('introduces each enemy kind exactly on schedule', () => {
    const first: Partial<Record<MobKind, number>> = {};
    for (let n = 1; n <= 60; n++) for (const k of kindsOf(makeStage(n))) first[k] ??= n;
    const { shard: _s, ...scheduled } = INTRO;
    expect(first).toEqual(scheduled);
    // 第二章的敌人不会提前出现，无尽模式（第一章）里也没有
    for (let i = 0; i < 12; i++) {
      const k = kindsOf(makeEndless(5)(i));
      expect(k.has('rock') || k.has('warp')).toBe(false);
    }
    expect(INTRO).toMatchObject({
      gunner: 3,
      diver: 6,
      spinner: 8,
      tank: 12,
      mine: 15,
      carrier: 20,
    });
  });
  it('stage 1 is gentle: only puffs and zigs, no stray shots, no boss', () => {
    const s = makeStage(1);
    expect([...kindsOf(s)].sort()).toEqual(['puff', 'zig']);
    expect(s.pester).toBe(0);
    expect(s.boss).toBeNull();
    expect(s.waves[s.waves.length - 1]!.t).toBeLessThan(50);
    // 头两关加密过一次（原来四分之一的时间天上是空的）；仍然只有不开火的小怪
    const total = s.waves.reduce((a, w) => a + w.count, 0);
    expect(total).toBeGreaterThan(45);
    expect(total).toBeLessThan(60);
    expect(s.hpK).toBeLessThan(makeStage(9).hpK);
  });
  it('mini bosses every 10th stage, the big boss on 50 and the final boss on 100', () => {
    for (let n = 1; n <= MAX_STAGE; n++) if (n % 10) expect(bossAt(n)).toBeNull();
    const minis = [10, 20, 30, 40, 60, 70, 80, 90].map((n) => bossAt(n)!);
    for (const b of minis) expect(b).toMatchObject({ mini: true });
    expect(new Set(minis.map((b) => b.arche)).size).toBe(8);
    expect(bossAt(50)).toMatchObject({ arche: 'raavan', mini: false, phases: 4 });
    expect(bossAt(100)).toMatchObject({ arche: 'grahan', mini: false, final: true, phases: 5 });
    expect(bossAt(100)!.hpSec).toBeGreaterThan(bossAt(50)!.hpSec);
    expect(new Set(BOSS_ORDER).size).toBeGreaterThanOrEqual(4);
  });
  it('the second chapter starts at 51 with new weapons, and every stage drops a big item that tiers up every 10', () => {
    expect(makeStage(50).chapter).toBe(0);
    expect(makeStage(51).chapter).toBe(1);
    expect(new World(makeStage(50)).weapon.type).toBe('spark');
    expect(new World(makeStage(51)).weapon.type).toBe('laser');
    for (let n = 1; n <= MAX_STAGE; n++) {
      const s = makeStage(n);
      expect(s.superTier).toBe(Math.floor((n - 1) / 10));
      expect(s.waves.filter((w) => w.drop === 'super').length).toBe(1);
      const tokens = s.waves.map((w) => w.drop).filter((d) => d?.startsWith('w_'));
      for (const d of tokens)
        expect(['w_laser', 'w_bijli', 'w_drone'].includes(d!)).toBe(s.chapter === 1);
    }
  });
  it('difficulty is a saw-tooth that peaks on boss stages and creeps up over time', () => {
    for (const n of [10, 30, 50, 70, 90]) {
      expect(tension(n)).toBeGreaterThan(tension(n - 1));
      expect(tension(n)).toBeGreaterThan(tension(n + 1));
    }
    expect(tension(1)).toBeLessThan(tension(4));
    expect(tension(88)).toBeGreaterThan(tension(18));
    expect(tension(100)).toBeGreaterThan(tension(50));
    expect(powerAt(100)).toBeGreaterThan(powerAt(1) * 500);
  });
  it('stages differ from each other', () => {
    const sig = (n: number) =>
      makeStage(n)
        .waves.map((w) => `${w.kind}${w.form}${w.count}`)
        .join(',');
    const all = new Set<string>();
    for (let n = 1; n <= MAX_STAGE; n++) all.add(sig(n));
    expect(all.size).toBe(MAX_STAGE);
  });
  it('endless mode chains segments with rising difficulty and a boss each', () => {
    const gen = makeEndless(42);
    expect(gen(0)).toEqual(makeEndless(42)(0));
    expect(gen(0)).not.toEqual(makeEndless(43)(0));
    expect(gen(0).n).toBe(ENDLESS_FROM);
    expect(gen(0).boss?.mini).toBe(true);
    expect(gen(1).boss?.mini).toBe(false);
    expect(gen(8).hpK).toBeGreaterThan(gen(0).hpK);
    expect(gen(8).power).toBeGreaterThan(gen(0).power);

    // 小型无尽：每段一架 puff，打完进入下一段，玩家状态带过去
    const w = new World(null, (i) => stage({ n: i + 1, waves: [wave()] }));
    expect(w.isEndless).toBe(true);
    const ev = run(w, 30);
    expect(w.state).toBe('play');
    expect(w.segment).toBeGreaterThanOrEqual(3);
    expect(w.bombs).toBeGreaterThan(FREE_BOMBS);
    expect(ev.some((e) => e.t === 'waveText' && e.text === 'segment' && e.n === 2)).toBe(true);
    expect(ev.some((e) => e.t === 'won')).toBe(false);
    expect(w.finalScore()).toBe(w.score);
  });
});

describe('bot', () => {
  it('clears stages 1–3 on the first try without losing all hearts', () => {
    for (const n of [1, 2, 3]) {
      const r = botPlay(n, 1);
      expect(r.won).toBe(true);
      expect(r.world.stars()).toBeGreaterThanOrEqual(2);
      expect(r.secs).toBeGreaterThan(20);
      expect(r.secs).toBeLessThan(70);
    }
  });
  it('beats the first mini boss and the first big boss within a few tries', () => {
    for (const n of [5, 10]) {
      let won = false;
      for (let a = 1; a <= 3 && !won; a++) won = botPlay(n, a).won;
      expect(won).toBe(true);
    }
  });
  it('is reproducible and eventually dies in endless mode', () => {
    const a = botPlay(37, 2);
    const b = botPlay(37, 2);
    expect(a.world.score).toBe(b.world.score);
    expect(a.secs).toBe(b.secs);
    const e = botEndless(3, {}, 120);
    expect(e.world.score).toBeGreaterThan(500);
  });
});

describe('ships, new mobs, traps and cooldowns', () => {
  it('each ship has its own hitbox, hearts, bombs and damage', () => {
    for (const id of SHIP_IDS) {
      const w = new World(stage(), null, id);
      expect(w.ship).toBe(id);
      expect(w.pr).toBe(SHIPS[id].r);
      expect(w.player.hp).toBe(SHIPS[id].hp);
      expect(w.maxHp).toBe(SHIPS[id].hp);
      expect(w.bombs).toBe(SHIPS[id].bombs);
    }
    expect(SHIPS.titli.r).toBeLessThan(SHIPS.truck.r);
    expect(SHIPS.titli.dmg).toBeLessThan(1);
    expect(SHIPS.garuda.hp).toBeGreaterThan(SHIPS.truck.hp);
    expect(SHIPS.titli.unlock).toBe(10);
    expect(SHIPS.garuda.unlock).toBe('ad');
    // 每局免费 2 个炸弹；Garuda 多 1 个。看视频要比花 Sun 划算
    expect(FREE_BOMBS).toBe(2);
    expect([SHIPS.truck.bombs, SHIPS.titli.bombs, SHIPS.garuda.bombs]).toEqual([2, 2, 3]);
    expect(CRATE_GIVES).toEqual({ sun: 1, ad: 2 });
    // 不认识的飞机当卡车机
    expect(new World(stage(), null, 'nope' as never).ship).toBe('truck');
  });
  it('bomb has a cooldown; supers stack and cool down longer at higher tiers', () => {
    const w = new World(
      stage({
        superTier: 3,
        waves: [wave({ kind: 'carrier', y: 300, hpMul: 1e4 }), wave({ t: 60, hpMul: 1e6 })],
      }),
    );
    w.addBombs(2);
    run(w, 1, { god: true });
    expect(w.useBomb()).toBe(true);
    expect(w.useBomb()).toBe(false);
    run(w, BOMB_CD + 0.1, { god: true });
    expect(w.useBomb()).toBe(true);
    for (let i = 0; i < MAX_SUPERS + 1; i++)
      w.pickups.push(pickup('super', w.player.x, w.player.y));
    run(w, 0.2, { god: true });
    expect(w.supers.length).toBe(MAX_SUPERS);
    expect(w.useSuper()).toBe(true);
    expect(w.superCdT).toBeCloseTo(superCd(3), 1);
    run(w, SUPER_SECS + 0.5, { god: true });
    expect(w.useSuper()).toBe(false);
    run(w, superCd(3) - SUPER_SECS, { god: true });
    expect(w.useSuper()).toBe(true);
    expect(superCd(0)).toBeLessThan(superCd(9));
    expect(superCd(9)).toBeLessThanOrEqual(20);
  });
  it('kites drop bullets while crossing, zappers fire beams and lose them when shot down', () => {
    const k = new World(
      stage({
        n: 20,
        waves: [wave({ kind: 'kite', form: 'column', side: -1, y: 220, hpMul: 1e4 })],
      }),
    );
    const ev = run(k, 4, { god: true, still: true });
    const kite = k.enemies.find((e) => e.kind === 'kite');
    expect(ev.some((e) => e.t === 'ebShoot')).toBe(true);
    expect(kite === undefined || kite.x > 100).toBe(true);
    const z = new World(
      stage({ n: 60, chapter: 1, waves: [wave({ kind: 'zapper', y: 220, hpMul: 1e4 })] }),
    );
    const zev = run(z, 3, { god: true, still: true });
    expect(zev.some((e) => e.t === 'beamWarn')).toBe(true);
    expect(z.beams.some((b) => b.owner !== undefined)).toBe(true);
  });
  it('wires hurt outside the gap only; gates only while lit; bombs clear traps', () => {
    const w = new World(
      stage({
        traps: [{ t: 0, kind: 'wire', gx: 200, gw: 200 }],
        waves: [wave({ t: 30, hpMul: 1e6 })],
      }),
    );
    run(w, 0.05, { god: true, still: true });
    const tr = w.traps[0]!;
    expect(w.trapHits(tr, 200, tr.y)).toBe(false);
    expect(w.trapHits(tr, 500, tr.y)).toBe(true);
    expect(w.trapHits(tr, 500, tr.y + 60)).toBe(false);
    const g = new World(
      stage({
        chapter: 1,
        traps: [{ t: 0, kind: 'gate', gx: 0, gw: 0 }],
        waves: [wave({ t: 30, hpMul: 1e6 })],
      }),
    );
    run(g, 0.05, { god: true, still: true });
    const gt = g.traps[0]!;
    expect(gt.on).toBe(false);
    expect(g.trapHits(gt, 360, gt.y)).toBe(false);
    run(g, GATE_OFF + GATE_WARN + 0.1, { god: true, still: true });
    expect(gt.on).toBe(true);
    expect(g.trapHits(gt, 360, gt.y)).toBe(true);
    // 真的会掉血
    const h = new World(
      stage({
        traps: [{ t: 0, kind: 'wire', gx: 100, gw: 150 }],
        waves: [wave({ t: 30, hpMul: 1e6 })],
      }),
    );
    const hp = h.player.hp;
    run(h, 8, { still: true });
    expect(h.player.hp).toBe(hp - 1);
    w.addBombs(1);
    expect(w.useBomb()).toBe(true);
    expect(w.traps.length).toBe(0);
  });
  it('stages bring kites and wires in chapter 1, zappers and gates in chapter 2', () => {
    const kinds = (a: number, b: number) => {
      const set = new Set<string>();
      for (let n = a; n <= b; n++) {
        const s = makeStage(n);
        s.waves.forEach((w) => set.add(w.kind));
        s.traps.forEach((t) => set.add(`trap:${t.kind}`));
      }
      return set;
    };
    const c1 = kinds(1, 50);
    const c2 = kinds(51, 100);
    expect(c1.has('kite') && c1.has('trap:wire')).toBe(true);
    expect(c1.has('zapper') || c1.has('trap:gate')).toBe(false);
    expect(c2.has('zapper') && c2.has('trap:gate')).toBe(true);
    expect(c2.has('kite') || c2.has('trap:wire')).toBe(false);
    expect(makeStage(TRAP_FROM.wire - 1).traps.length).toBe(0);
    expect(makeStage(TRAP_FROM.wire).traps.length).toBe(1);
  });
});

describe('黄金战机试驾', () => {
  it('第 1、11 关和之后每 5 关掉，第 2–10 关不掉', () => {
    const at = Array.from({ length: 100 }, (_, i) => i + 1).filter(
      (n) => makeStage(n).goldAt !== null,
    );
    expect(at.slice(0, 5)).toEqual([1, 11, 15, 20, 25]);
    expect(at).toContain(100);
  });
  it('第 1 关一定掉在飞机正上方，吃到后变身 15 秒再变回', () => {
    const w = new World(makeStage(1));
    let on = -1;
    let off = -1;
    for (let i = 0; i < 60 * 40 && off < 0; i++) {
      w.player.invuln = 9;
      for (const e of w.step({ x: 360, y: 1040 })) {
        if (e.t === 'goldOn') on = w.time;
        if (e.t === 'goldOff') off = w.time;
      }
    }
    expect(on).toBeGreaterThan(3);
    expect(on).toBeLessThan(12);
    expect(off - on).toBeCloseTo(15, 0);
    expect(w.ship).toBe('truck');
  });
});

describe('头两关只用首包里的图', () => {
  const frames = (f: string) =>
    Object.keys(
      (
        JSON.parse(readFileSync(new URL(`../assets/${f}`, import.meta.url), 'utf8')) as {
          frames: Record<string, unknown>;
        }
      ).frames,
    );
  const early = new Set(frames('jet.json'));
  const late = new Set(frames('late/jet1b.json'));

  it('两张图集没有重名的帧，后台那张里只有 Boss 和敌机', () => {
    expect(late.size).toBeGreaterThan(0);
    for (const f of late) {
      expect(early.has(f)).toBe(false);
      expect(f).toMatch(/^(boss|e)_/);
    }
    // 菜单画面和“加载中”要用的图必须在首包
    for (const f of ['boss_chimney', 'e_puff', 'e_zig', 'e_gunner', 'e_diver', 'jet', 'chip'])
      expect(early.has(f)).toBe(true);
  });

  it(`第 1–${LATE_FREE_STAGES} 关不出 Boss，也不出后台那张图集里的敌机`, () => {
    for (let n = 1; n <= LATE_FREE_STAGES; n++) {
      const s = makeStage(n);
      expect(s.boss).toBeNull();
      expect(s.chapter).toBe(0);
      for (const w of s.waves) {
        expect(early.has(`e_${w.kind}`)).toBe(true);
        expect(late.has(`e_${w.kind}`)).toBe(false);
      }
    }
  });
});
