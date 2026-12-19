/**
 * 正式美术的 3D 视角舞台：场地背景图 + 透视缩放的角色精灵（击球手、投手、守场员、裁判）、三柱门、球和影子。
 * 规则都在 logic/，这里只把世界坐标（米）投影到屏幕并选帧。
 *
 * 角色精灵是「底图 + 遮罩」两层（content/art/pipeline/chakka/pack.py 生成），遮罩 setTint 换队服颜色。
 */
import Phaser from 'phaser';
import { PITCH, type Fielder } from '../../logic/field';
import { project, type Camera } from './projection';

/** 精灵画布里 1 米对应多少像素（和 art 管线里的人物比例一致） */
const PX_PER_M = { batter: 172, bowler: 90, fielder: 84, umpire: 84, stumps: 148 } as const;

/** 世界 y → 显示深度：越近越靠前 */
export const depthOf = (y: number) => 200 - y;

export type BatterPose =
  'stance' | 'backlift' | 'drive_off' | 'drive_straight' | 'pull_leg' | 'loft' | 'block' | 'out';

/** 两层（底图 + 可染色遮罩）的角色精灵 */
export class Figure {
  readonly base: Phaser.GameObjects.Image;
  readonly mask: Phaser.GameObjects.Image;
  private frame = '';

  constructor(
    scene: Phaser.Scene,
    atlas: string,
    private prefix: string,
    frame: string,
    tint: number,
    origin: [number, number],
  ) {
    this.base = scene.add.image(0, 0, atlas, `${prefix}${frame}`).setOrigin(...origin);
    this.mask = scene.add
      .image(0, 0, atlas, `${prefix}${frame}_m`)
      .setOrigin(...origin)
      .setTint(tint);
    this.frame = frame;
  }

  setFrame(frame: string) {
    if (frame === this.frame) return this;
    this.frame = frame;
    this.base.setFrame(`${this.prefix}${frame}`);
    this.mask.setFrame(`${this.prefix}${frame}_m`);
    return this;
  }

  get current() {
    return this.frame;
  }

  place(x: number, y: number, scale: number, depth: number, flip = false) {
    for (const o of [this.base, this.mask]) {
      o.setPosition(x, y).setScale(scale).setDepth(depth).setFlipX(flip);
    }
    this.mask.setDepth(depth + 0.01);
    return this;
  }

  setVisible(v: boolean) {
    this.base.setVisible(v);
    this.mask.setVisible(v);
    return this;
  }

  setAlpha(a: number) {
    this.base.setAlpha(a);
    this.mask.setAlpha(a);
    return this;
  }

  setTint(c: number) {
    this.mask.setTint(c);
    return this;
  }

  /** 热手状态：底图带一点橙色 */
  setGlow(on: boolean) {
    if (on) this.base.setTint(0xffd6a8);
    else this.base.clearTint();
    return this;
  }

  destroy() {
    this.base.destroy();
    this.mask.destroy();
  }
}

/** 队服配色：我方击球手（按选中的击球手）和对手（按投手 id 散列） */
export const KIT_COLORS = [0x2f80ed, 0x1fa398, 0xe84a7f, 0xe23b3b, 0xff9f1c, 0x7b4fc9];
export const OPP_COLORS = [0x2e7d32, 0x0f766e, 0x7b4fc9, 0xc2410c, 0x1e3a8a, 0x9d174d, 0x334155];

export function oppColor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return OPP_COLORS[h % OPP_COLORS.length]!;
}

export interface StageOpts {
  venueKey: string;
  batterTint: number;
  oppTint: number;
  night: boolean;
}

export class Stage {
  readonly batter: Figure;
  readonly bowler: Figure;
  readonly umpire: Phaser.GameObjects.Image;
  readonly nearStumps: Phaser.GameObjects.Image;
  readonly farStumps: Phaser.GameObjects.Image;
  readonly ball: Phaser.GameObjects.Image;
  readonly ballGlow: Phaser.GameObjects.Image;
  readonly ballShadow: Phaser.GameObjects.Image;
  readonly marker: Phaser.GameObjects.Image;
  readonly trail: Phaser.GameObjects.Graphics;
  private fielders = new Map<number, Figure>();
  readonly oppTint: number;
  private trailPts: Array<{ x: number; y: number }> = [];

  constructor(
    private scene: Phaser.Scene,
    private cam: Camera,
    private o: StageOpts,
  ) {
    this.oppTint = o.oppTint;
    const { width: W, height: H } = scene.scale;
    const bg = scene.add.image(W / 2, H / 2, o.venueKey).setDepth(0);
    bg.setScale(Math.max(W / bg.width, H / bg.height));

    this.umpire = scene.add.image(0, 0, 'chakka', 'ump_stand').setOrigin(0.5, 190 / 200);
    this.placeImg(this.umpire, -0.95, PITCH.bowlStumpsY + 2.2, PX_PER_M.umpire);
    this.farStumps = scene.add.image(0, 0, 'chakka', 'stumps').setOrigin(0.5, 124 / 130);
    this.placeImg(this.farStumps, 0, PITCH.bowlStumpsY, PX_PER_M.stumps);
    this.bowler = new Figure(scene, 'chakka', 'bowl_', 'run_0', o.oppTint, [0.5, 228 / 240]);
    this.nearStumps = scene.add.image(0, 0, 'chakka', 'stumps').setOrigin(0.5, 124 / 130);
    this.placeImg(this.nearStumps, 0, PITCH.batStumpsY, PX_PER_M.stumps);
    this.batter = new Figure(scene, 'batter', 'bat_', 'stance', o.batterTint, [
      150 / 320,
      372 / 400,
    ]);
    this.placeBatter();

    this.marker = scene.add.image(0, 0, 'chakka', 'marker').setVisible(false);
    this.trail = scene.add.graphics();
    this.ballShadow = scene.add.image(0, 0, 'chakka', 'shadow').setVisible(false);
    this.ballGlow = scene.add
      .image(0, 0, 'chakka', 'glow')
      .setVisible(false)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.ball = scene.add.image(0, 0, 'chakka', o.night ? 'ball_white' : 'ball').setVisible(false);
  }

  private placeImg(img: Phaser.GameObjects.Image, x: number, y: number, ppm: number) {
    const p = project(this.cam, x, y, 0);
    img
      .setPosition(p.x, p.y)
      .setScale(p.scale / ppm)
      .setDepth(depthOf(y));
  }

  placeBatter() {
    const p = project(this.cam, -0.52, -0.22, 0);
    this.batter.place(p.x, p.y, p.scale / PX_PER_M.batter, depthOf(-0.22));
  }

  setBatterPose(pose: BatterPose) {
    this.batter.setFrame(pose);
  }

  /** 投手助跑：progress 0..1 跑到出手点；>1 为出手后的随球动作（秒） */
  setBowler(progress: number, releaseX: number, after = -1) {
    let frame: string;
    let y: number;
    let x = releaseX + 0.25;
    if (after >= 0) {
      // 出手后：随球前冲几步再停下
      frame = after < 0.35 ? 'follow' : 'run_0';
      y = PITCH.releaseY + 0.4 - Math.min(after, 0.6) * 2.4;
      x += Math.min(after, 0.6) * 0.8;
    } else {
      const p = Phaser.Math.Clamp(progress, 0, 1);
      y = PITCH.releaseY + 0.4 + (1 - p) * 10;
      if (p < 0.72) frame = Math.floor(p * 14) % 2 ? 'run_1' : 'run_0';
      else if (p < 0.88) frame = 'leap';
      else frame = 'release';
    }
    const pp = project(this.cam, x, y, 0);
    this.bowler.setFrame(frame).place(pp.x, pp.y, pp.scale / PX_PER_M.bowler, depthOf(y));
  }

  setUmpire(signal: 'stand' | 'four' | 'six' | 'out') {
    this.umpire.setFrame(`ump_${signal}`);
  }

  /** 守场员：只画在击球手前方的（守门员/切球手在镜头后面） */
  syncFielders(
    fielders: readonly Fielder[],
    chase?: { id: number; to: { x: number; y: number }; k: number; catching: boolean },
  ) {
    const seen = new Set<number>();
    const t = this.scene.time.now;
    for (const f of fielders) {
      if (f.role !== 'field' || f.y < 3) continue;
      seen.add(f.id);
      let fig = this.fielders.get(f.id);
      if (!fig) {
        fig = new Figure(this.scene, 'chakka', 'fld_', 'ready', this.o.oppTint, [0.5, 160 / 170]);
        this.fielders.set(f.id, fig);
      }
      let x = f.x;
      let y = f.y;
      let frame = 'ready';
      if (chase && chase.id === f.id) {
        x += (chase.to.x - f.x) * chase.k;
        y += (chase.to.y - f.y) * chase.k;
        if (chase.k >= 0.98) frame = chase.catching ? 'catch' : 'throw';
        else frame = Math.floor(t / 110) % 2 ? 'run_1' : 'run_0';
      }
      const p = project(this.cam, x, y, 0);
      const flip = chase?.id === f.id && chase.to.x < f.x;
      fig
        .setFrame(frame)
        .place(p.x, p.y, p.scale / PX_PER_M.fielder, depthOf(y), flip)
        .setVisible(p.depth > 2);
    }
    for (const [id, fig] of this.fielders) {
      if (!seen.has(id)) {
        fig.destroy();
        this.fielders.delete(id);
      }
    }
  }

  cheerFielders(on: boolean) {
    for (const fig of this.fielders.values()) fig.setFrame(on ? 'cheer' : 'ready');
  }

  /** 球 + 地面影子 + 拖尾；pos = null 时隐藏 */
  setBall(pos: { x: number; y: number; z: number } | null, glow = false): void {
    if (!pos) {
      this.ball.setVisible(false);
      this.ballShadow.setVisible(false);
      this.ballGlow.setVisible(false);
      this.trailPts = [];
      this.trail.clear();
      return;
    }
    const s = project(this.cam, pos.x, pos.y, pos.z);
    if (s.depth < 0.8) {
      this.setBall(null);
      return;
    }
    const sh = project(this.cam, pos.x, pos.y, 0);
    const r = Math.max(4.5, s.scale * 0.075);
    const d = depthOf(pos.y) + 0.5;
    this.ball
      .setVisible(true)
      .setPosition(s.x, s.y)
      .setScale((r * 2) / 32)
      .setDepth(d);
    this.ballShadow
      .setVisible(true)
      .setPosition(sh.x, sh.y)
      .setScale((r * 2.6) / 60, (r * 1.1) / 20)
      .setAlpha(Phaser.Math.Clamp(1 - pos.z / 6, 0.25, 0.9))
      .setDepth(d - 0.6);
    this.ballGlow
      .setVisible(glow)
      .setPosition(s.x, s.y)
      .setScale((r * 6) / 96)
      .setTint(0xff9f1c)
      .setDepth(d - 0.1);
    // 拖尾：最近 8 个屏幕位置
    this.trailPts.push({ x: s.x, y: s.y });
    if (this.trailPts.length > 8) this.trailPts.shift();
    const g = this.trail.clear().setDepth(d - 0.2);
    for (let i = 1; i < this.trailPts.length; i++) {
      const a = this.trailPts[i - 1]!;
      const b = this.trailPts[i]!;
      const k = i / this.trailPts.length;
      g.lineStyle(r * 1.6 * k, glow ? 0xffb347 : 0xffffff, 0.35 * k);
      g.lineBetween(a.x, a.y, b.x, b.y);
    }
  }

  /** 落点标记：revealed（用了读球）时是金色，平时是白色 */
  setMarker(pitch: { x: number; y: number } | null, alpha: number, revealed: boolean) {
    if (!pitch) {
      this.marker.setVisible(false);
      return;
    }
    const s = project(this.cam, pitch.x, pitch.y, 0);
    const w = s.scale * (revealed ? 0.9 : 0.7);
    this.marker
      .setVisible(true)
      .setPosition(s.x, s.y)
      .setScale(w / 150, (w * 0.4 * (this.cam.camH / (pitch.y + this.cam.camBack)) * 2.2) / 54)
      .setTint(revealed ? 0xffc93c : 0xffffff)
      .setAlpha(alpha)
      .setDepth(depthOf(pitch.y) - 1);
  }

  /** 被投杀/跑杀：三柱门倒下、横木飞出 */
  breakStumps() {
    if (this.nearStumps.frame.name === 'stumps_broken') return;
    this.nearStumps.setFrame('stumps_broken');
    const sc = this.scene;
    for (const dir of [-1, 1]) {
      const b = sc.add
        .image(
          this.nearStumps.x + dir * 12,
          this.nearStumps.y - this.nearStumps.displayHeight,
          'chakka',
          'bail',
        )
        .setScale(this.nearStumps.scale)
        .setDepth(this.nearStumps.depth + 1);
      sc.tweens.add({
        targets: b,
        x: b.x + dir * Phaser.Math.Between(60, 110),
        y: b.y - Phaser.Math.Between(40, 90),
        angle: dir * Phaser.Math.Between(240, 520),
        duration: 420,
        ease: 'Quad.Out',
        yoyo: false,
        onComplete: () =>
          sc.tweens.add({
            targets: b,
            y: this.nearStumps.y + 6,
            duration: 360,
            ease: 'Bounce.Out',
            onComplete: () =>
              sc.tweens.add({
                targets: b,
                alpha: 0,
                delay: 600,
                duration: 300,
                onComplete: () => b.destroy(),
              }),
          }),
      });
    }
  }

  fixStumps() {
    this.nearStumps.setFrame('stumps');
  }
}
