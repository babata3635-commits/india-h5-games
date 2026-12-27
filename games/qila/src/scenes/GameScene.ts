import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { burst, floatText, fadeIn, hitStop } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import { getParty } from '../../../_kit/src/party';
import { startRace, type RaceCtl } from '../../../_kit/src/race';
import { adsOn, canGet, payEntry, sdkReady, spend, spendError } from '../../../_kit/src/sdk';
import { fmtBig, mixSeed } from '../../../_kit/src/td';
import {
  coinPill,
  loadSave,
  mergeFx,
  showResult,
  showRevive,
  speedButton,
  traitOf,
  waveBanner,
  type OutcomeOpts,
} from '../../../_kit/src/tdui';
import { iconButton, itemChip, label, makeButton, sunPill, toast } from '../../../_kit/src/ui';
import { Battle, type BattleEvent, type Enemy } from '../logic/battle';
import {
  COLS,
  CRATE_COINS,
  FORMS,
  HEARTS,
  MAX_LEVEL,
  ROAR_STUN,
  SLOTS,
  type WeaponId,
} from '../logic/defs';
import { ENDLESS_FROM, makeStage, tune } from '../logic/stage';
import { DEF } from '../def';

/** 和 content/art/pipeline/td/art.py 里的 QPATH 一致（背景坐标）。 */
const PATH: Array<[number, number]> = [
  [-60, 236],
  [590, 236],
  [590, 412],
  [130, 412],
  [130, 588],
  [360, 588],
  [360, 690],
];
const SLOT_X0 = 104;
const SLOT_Y0 = 790;
const SLOT_STEP = 124;
const MAX_REVIVES = 2;
const MAX_CRATES = 3;
/** 看广告换道具：前 10 关难度不动，之后怪物血量乘这个数 */
const AD_EASY_STAGES = 10;
const AD_HP = 1.5;

interface EnemyView {
  img: Phaser.GameObjects.Image;
  ice?: Phaser.GameObjects.Image;
  flip: boolean;
  big: boolean;
}

/** 路径上的点：pos 0..1 按长度均匀分布。 */
class Path {
  private lens: number[] = [0];
  readonly total: number;
  constructor(
    private pts: Array<[number, number]>,
    private oy: number,
  ) {
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1]!;
      const [bx, by] = pts[i]!;
      this.lens.push(this.lens[i - 1]! + Math.hypot(bx - ax, by - ay));
    }
    this.total = this.lens[this.lens.length - 1]!;
  }
  at(pos: number): { x: number; y: number; dx: number } {
    const d = Phaser.Math.Clamp(pos, 0, 1) * this.total;
    let i = 1;
    while (i < this.lens.length - 1 && this.lens[i]! < d) i++;
    const [ax, ay] = this.pts[i - 1]!;
    const [bx, by] = this.pts[i]!;
    const seg = this.lens[i]! - this.lens[i - 1]!;
    const k = seg ? (d - this.lens[i - 1]!) / seg : 0;
    return { x: ax + (bx - ax) * k, y: ay + (by - ay) * k + this.oy, dx: Math.sign(bx - ax) };
  }
}

export class GameScene extends Phaser.Scene {
  private logic!: Battle;
  private path!: Path;
  private oy = 0;
  private stageN = 1;
  private endless = false;
  private speed = 1;
  private ended = false;
  private revives = 0;
  private towers: (Phaser.GameObjects.Image | null)[] = [];
  private stuns: (Phaser.GameObjects.Image | null)[] = [];
  private highlights: Phaser.GameObjects.Image[] = [];
  private enemies = new Map<number, EnemyView>();
  private lastPos = new Map<number, { x: number; y: number }>();
  private bars!: Phaser.GameObjects.Graphics;
  private zaps!: Phaser.GameObjects.Graphics;
  private hearts: Phaser.GameObjects.Image[] = [];
  private coins!: ReturnType<typeof coinPill>;
  private summonBtn!: ReturnType<typeof makeButton>;
  private crateChip?: ReturnType<typeof itemChip>;
  private waveText!: Phaser.GameObjects.Text;
  private dragFrom = -1;
  private dragMoved = false;
  private fxCount = 0;
  private openPause!: () => void;
  /** 好友比分：同一张图、同一串无尽波次，限时比击杀 */
  private party = false;
  private race: RaceCtl | null = null;

  constructor() {
    super('Game');
  }

  init(data: { stage?: number; endless?: boolean; party?: boolean }) {
    const save = loadSave(DEF.gameId);
    const raceSeed = data.party ? getParty()?.raceSeed : null;
    this.party = raceSeed != null;
    this.race = null;
    this.endless = !!data.endless || this.party;
    this.stageN = this.party
      ? ENDLESS_FROM
      : this.endless
        ? Math.max(ENDLESS_FROM, save.cleared)
        : Phaser.Math.Clamp(data.stage ?? save.cleared + 1, 1, 999);
    this.ended = false;
    this.revives = 0;
    this.towers = new Array(SLOTS).fill(null);
    this.stuns = new Array(SLOTS).fill(null);
    this.enemies.clear();
    this.lastPos.clear();
    this.hearts = [];
    this.dragFrom = -1;
    this.fxCount = 0;
    // 看广告换道具开着时：每局送 1 个补给箱，第 11 关起怪物血量 ×1.5（好友比分不动）。
    // 机器人演算（tools/adkit.ts 300 3 6 1.5）：带上送的补给箱，一次通过率 会玩 78% / 新手 74%。
    tune.hp = adsOn() && !this.party && this.stageN > AD_EASY_STAGES ? AD_HP : 1;
    // 好友比分：所有人同一个种子、工坊等级都按 0 算，公平
    this.logic = new Battle(makeStage(this.stageN), {
      levels: this.party ? [] : save.levels,
      seed: this.party ? raceSeed! >>> 0 : mixSeed(this.stageN, Date.now() & 0xffff),
      unlockStage: this.party ? ENDLESS_FROM + 1 : save.cleared + 1,
      endlessAnchor: this.endless ? this.stageN : undefined,
    });
  }

  create() {
    if (!this.party) payEntry(this, { level: this.stageN });
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    this.oy = Math.round((H - 1280) / 2);
    this.add.rectangle(0, 0, W, this.oy + 2, 0x7fd1f2).setOrigin(0);
    this.add.rectangle(0, this.oy + 1270, W, H, 0xc98a52).setOrigin(0);
    this.add.image(W / 2, this.oy, 'bg_qila').setOrigin(0.5, 0);
    const barTop = Math.min(H - 140, this.oy + 1140);
    this.add.rectangle(0, barTop, W, H - barTop, 0x3a2a3a, 1).setOrigin(0);
    this.add.rectangle(0, barTop, W, 6, 0x1d2b53, 0.6).setOrigin(0);
    this.path = new Path(PATH, this.oy);

    // 炮位
    for (let s = 0; s < SLOTS; s++) {
      const { x, y } = this.slotXY(s);
      this.add.image(x, y, DEF.atlas, 'slot');
      const hl = this.add.image(x, y, DEF.atlas, 'slot_hi').setVisible(false).setDepth(2);
      this.highlights.push(hl);
      const zone = this.add
        .zone(x, y, SLOT_STEP, SLOT_STEP)
        .setInteractive({ useHandCursor: true });
      zone.on('pointerdown', (p: Phaser.Input.Pointer) => this.startDrag(s, p));
    }
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.moveDrag(p));
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.endDrag(p));

    this.bars = this.add.graphics().setDepth(40);
    this.zaps = this.add.graphics().setDepth(45);

    // HUD
    if (this.party) {
      // 顶部一行归比分条；不能暂停、不用 Sun 道具
      this.openPause = () => undefined;
      this.race = startRace(this, { onStop: () => (this.ended = true) });
    } else {
      this.openPause = bindPause(this, {
        home: 'Menu',
        restart: () =>
          this.scene.restart(this.endless ? { endless: true } : { stage: this.stageN }),
      });
      iconButton(this, 56, 58, 'btn_pause', () => this.openPause(), 72);
    }
    this.coins = coinPill(
      this,
      this.party ? W - 250 : 104,
      this.party ? 132 : 58,
      [DEF.atlas, 'coin'],
      this.logic.coins,
    );
    if (!this.party) sunPill(this, W - 236, 58);
    for (let i = 0; i < HEARTS; i++)
      this.hearts.push(this.add.image(46 + i * 48, 132, DEF.atlas, 'heart').setDepth(500));
    this.waveText = label(this, W / 2 + 60, 132, '', { size: 32, color: '#FFFFFF' }).setDepth(500);
    label(
      this,
      W - 20,
      132,
      this.party ? '' : this.endless ? t('td.endless') : t('td.stage', { n: num(this.stageN) }),
      {
        size: 30,
        color: '#FFC93C',
      },
    )
      .setOrigin(1, 0.5)
      .setDepth(500);

    // 底栏
    const by = H - 72;
    this.summonBtn = makeButton(this, W / 2, by, '0000', () => this.summon(), {
      width: 330,
      height: 104,
    });
    speedButton(this, W - 70, by, (k) => (this.speed = k));
    if (sdkReady() && !this.party) {
      this.crateChip = itemChip(
        this,
        74,
        by - 14,
        'extra_moves',
        undefined,
        () => void this.buyCrate(),
        84,
      );
    }
    this.refreshHud();
    // 开局免费送两件
    this.time.delayedCall(350, () => {
      this.summon(true);
      this.time.delayedCall(220, () => this.summon(true));
    });
    if (this.stageN === 1 && !this.endless) {
      this.time.delayedCall(900, () => toast(this, t('qila.tutorial'), 4200));
    }
  }

  override update(_t: number, delta: number) {
    if (this.ended) return;
    const dt = Math.min(0.1, delta / 1000) * this.speed;
    const events = this.logic.step(dt);
    for (const e of events) this.onEvent(e);
    this.syncEnemies();
    this.refreshHud();
  }

  // ───────────────────────── 布局

  private slotXY(s: number) {
    return {
      x: SLOT_X0 + (s % COLS) * 128,
      y: SLOT_Y0 + Math.floor(s / COLS) * SLOT_STEP + this.oy,
    };
  }

  private slotAt(x: number, y: number) {
    for (let s = 0; s < SLOTS; s++) {
      const p = this.slotXY(s);
      if (Math.abs(p.x - x) < 64 && Math.abs(p.y - y) < SLOT_STEP / 2) return s;
    }
    return -1;
  }

  private towerScale(level: number) {
    return 0.86 + level * 0.02;
  }

  private placeTower(s: number, pop = false) {
    this.towers[s]?.destroy();
    this.towers[s] = null;
    const tw = this.logic.slots[s];
    if (!tw) return;
    const { x, y } = this.slotXY(s);
    const img = this.add.image(x, y - 6, DEF.atlas, `w_${tw.type}_${tw.level}`).setDepth(10);
    const k = this.towerScale(tw.level);
    img.setScale(pop ? 0 : k);
    if (pop) this.tweens.add({ targets: img, scale: k, duration: 320, ease: 'Back.Out' });
    if (tw.level >= 5) {
      // 高等级的底座光环慢慢呼吸
      this.tweens.add({
        targets: img,
        scale: k * 1.04,
        duration: 900,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
        delay: 320,
      });
    }
    this.towers[s] = img;
  }

  // ───────────────────────── 操作

  private summon(free = false) {
    if (this.ended) return;
    if (free) this.logic.coins += this.logic.summonPrice;
    if (!this.logic.emptySlots.length) {
      toast(this, t('qila.full'));
      return;
    }
    const got = this.logic.summon();
    if (!got) {
      toast(this, t('qila.needCoins'));
      return;
    }
    Sfx.play('summon', { rate: 0.95 + Math.random() * 0.1 });
    const { x, y } = this.slotXY(got.slot);
    burst(
      this,
      x,
      y,
      'fx-spark',
      10,
      { tint: [0xffc93c, 0xffffff], speed: { min: 80, max: 260 } },
      20,
    );
    this.placeTower(got.slot, true);
    this.refreshHud();
  }

  private async buyCrate() {
    if (this.ended || this.logic.crates >= MAX_CRATES) return;
    const r = await spend('extra_moves');
    if (r !== 'ok') {
      if (r === 'error') toast(this, spendError('extra_moves'));
      return;
    }
    Sfx.play('sun_spend');
    this.logic.crate();
    const { width: W, height: H } = this.scale;
    const crate = this.add
      .image(W / 2, H * 0.45, DEF.atlas, 'crate')
      .setDepth(700)
      .setScale(0);
    this.tweens.add({
      targets: crate,
      scale: 1.6,
      duration: 300,
      ease: 'Back.Out',
      yoyo: true,
      hold: 300,
      onComplete: () => crate.destroy(),
    });
    burst(
      this,
      W / 2,
      H * 0.45,
      DEF.atlas,
      16,
      { speed: { min: 200, max: 500 }, scale: { start: 0.8, end: 0.2 } },
      700,
      'coin',
    );
    floatText(this, W / 2, H * 0.4, `+${CRATE_COINS}`, { size: 60, color: '#FFC93C', depth: 710 });
    if (this.logic.crates >= MAX_CRATES) this.crateChip?.setEnabled(false);
  }

  private startDrag(s: number, p: Phaser.Input.Pointer) {
    if (this.ended || !this.logic.slots[s] || !this.towers[s]) return;
    this.dragFrom = s;
    this.dragMoved = false;
    const img = this.towers[s]!;
    this.tweens.killTweensOf(img);
    img.setDepth(60).setScale(this.towerScale(this.logic.slots[s]!.level) * 1.12);
    img.setPosition(p.x, p.y - 30);
    Sfx.play('ui_click', { volume: 0.5 });
    for (let o = 0; o < SLOTS; o++) this.highlights[o]!.setVisible(this.logic.canMerge(s, o));
  }

  private moveDrag(p: Phaser.Input.Pointer) {
    if (this.dragFrom < 0) return;
    const img = this.towers[this.dragFrom];
    if (!img) return;
    if (Math.hypot(p.x - p.downX, p.y - p.downY) > 12) this.dragMoved = true;
    img.setPosition(p.x, p.y - 30);
  }

  private endDrag(p: Phaser.Input.Pointer) {
    const from = this.dragFrom;
    if (from < 0) return;
    this.dragFrom = -1;
    this.highlights.forEach((h) => h.setVisible(false));
    const to = this.slotAt(p.x, p.y - 30);
    if (!this.dragMoved || to < 0 || to === from) {
      this.placeTower(from);
      if (!this.dragMoved) this.showInfo(from);
      return;
    }
    const before = this.logic.slots[to] ? { ...this.logic.slots[to]! } : null;
    const r = this.logic.drag(from, to);
    this.placeTower(from);
    this.placeTower(to, r === 'merge');
    if (r === 'merge') {
      const tw = this.logic.slots[to]!;
      const { x, y } = this.slotXY(to);
      const trait = traitOf(
        FORMS[tw.type][tw.level - 2]! as unknown as Record<string, unknown>,
        FORMS[tw.type][tw.level - 1]! as unknown as Record<string, unknown>,
      );
      mergeFx(this, x, y, tw.level, MAX_LEVEL, trait);
      vibrate(tw.level >= 5 ? [20, 30, 40] : 15);
      if (tw.level >= 6) hitStop(this, 80);
    } else if (r) {
      Sfx.play('summon', { volume: 0.4, rate: 1.3 });
      if (before) this.placeTower(from);
    }
    this.refreshHud();
  }

  private showInfo(s: number) {
    const tw = this.logic.slots[s];
    if (!tw) return;
    const dmg = fmtBig(this.logic.damageOf(tw));
    const haste = this.logic.hasteOf(s);
    toast(
      this,
      `${t(`qila.unit.${tw.type}`)} LV ${tw.level} · ${t(`qila.how.${tw.type}`, { dmg })}${haste ? ` · +${Math.round(haste * 100)}%⚡` : ''}`,
      2400,
    );
  }

  // ───────────────────────── 事件 → 画面

  private onEvent(e: BattleEvent) {
    switch (e.k) {
      case 'spawn':
        this.spawnView(e.id, e.type);
        break;
      case 'shot':
        this.shotFx(e.slot, e.type as WeaponId, e.level, e.targets, e.splash);
        break;
      case 'die': {
        const v = this.enemies.get(e.id);
        const at = this.lastPos.get(e.id);
        if (at) {
          burst(
            this,
            at.x,
            at.y,
            'fx-spark',
            e.type === 'boss' ? 30 : 7,
            {
              tint: [0xffffff, 0xffc93c],
              speed: { min: 60, max: e.type === 'boss' ? 500 : 220 },
              lifespan: 380,
            },
            50,
          );
          if (this.fxCount < 80)
            floatText(this, at.x, at.y - 30, `+${e.coin}`, {
              size: 26,
              color: '#FFC93C',
              rise: 50,
              hold: 150,
              depth: 55,
            });
          if (e.type === 'boss') {
            this.cameras.main.shake(300, 0.01);
            Sfx.play('win', { volume: 0.5, rate: 1.2 });
          }
        }
        Sfx.play('die', { volume: 0.35, rate: 0.85 + Math.random() * 0.4 });
        if (v) {
          this.tweens.add({
            targets: v.img,
            scale: 0,
            alpha: 0,
            duration: 160,
            onComplete: () => v.img.destroy(),
          });
          v.ice?.destroy();
        }
        this.enemies.delete(e.id);
        break;
      }
      case 'leak': {
        const v = this.enemies.get(e.id);
        v?.img.destroy();
        v?.ice?.destroy();
        this.enemies.delete(e.id);
        Sfx.play('leak');
        vibrate(60);
        this.cameras.main.shake(260, 0.012);
        this.cameras.main.flash(140, 255, 60, 60);
        const h = this.hearts[e.hearts];
        if (h) {
          this.tweens.add({
            targets: h,
            scale: 1.6,
            duration: 120,
            yoyo: true,
            onComplete: () => h.setFrame('heart_off'),
          });
        }
        break;
      }
      case 'heal':
        for (const id of e.targets) {
          const at = this.lastPos.get(id);
          if (at && this.fxCount < 80)
            burst(
              this,
              at.x,
              at.y - 20,
              'fx-spark',
              3,
              { tint: 0x5bba47, speed: { min: 20, max: 60 }, lifespan: 500 },
              50,
            );
        }
        break;
      case 'roar': {
        Sfx.play('stun');
        const v = this.enemies.get(e.id);
        if (v)
          this.tweens.add({ targets: v.img, scale: v.img.scale * 1.2, duration: 150, yoyo: true });
        this.cameras.main.shake(250, 0.006);
        const { x, y } = this.slotXY(e.slot);
        this.stuns[e.slot]?.destroy();
        const st = this.add.image(x, y - 56, DEF.atlas, 'stun').setDepth(30);
        this.stuns[e.slot] = st;
        this.tweens.add({ targets: st, angle: 360, duration: 900, repeat: -1 });
        this.towers[e.slot]?.setTint(0x777788);
        this.time.delayedCall((ROAR_STUN * 1000) / this.speed, () => {
          st.destroy();
          if (this.stuns[e.slot] === st) this.stuns[e.slot] = null;
          this.towers[e.slot]?.clearTint();
        });
        break;
      }
      case 'wave': {
        const total = this.logic.wavesTotal;
        const text = this.endless
          ? t('td.waveN', { n: e.index + 1 })
          : t('td.waveOf', { n: e.index + 1, m: total });
        waveBanner(this, e.boss ? t('td.bossComing') : text, e.boss);
        Sfx.play(e.boss ? 'boss' : 'wave');
        break;
      }
      case 'waveClear':
        floatText(this, this.scale.width / 2, this.oy + 690, `+${e.bonus}`, {
          size: 44,
          color: '#FFC93C',
        });
        Sfx.play('coin');
        break;
      case 'won':
        this.finish(true);
        break;
      case 'lost':
        this.finish(false);
        break;
    }
  }

  private spawnView(id: number, type: string) {
    const big = type === 'boss';
    const img = this.add.image(-80, -80, DEF.atlas, `e_${type}`).setDepth(big ? 25 : 20);
    img.setScale(type === 'swarm' ? 0.6 : type === 'brute' ? 0.95 : big ? 0.95 : 0.78);
    this.enemies.set(id, { img, flip: false, big });
    if (big) {
      img.setScale(0);
      this.tweens.add({ targets: img, scale: 0.95, duration: 500, ease: 'Back.Out' });
    }
  }

  private syncEnemies() {
    const now = this.logic.time;
    this.bars.clear();
    for (const e of this.logic.enemies) {
      const v = this.enemies.get(e.id);
      if (!v) continue;
      const p = this.path.at(e.pos);
      const frozen = now < e.frozenUntil;
      const bob = frozen ? 0 : Math.abs(Math.sin(now * 9 + e.id)) * (v.big ? 6 : 8);
      const yOff = v.big ? -50 : -30;
      v.img.setPosition(p.x, p.y + yOff - bob);
      if (p.dx !== 0) v.flip = p.dx > 0;
      v.img.setFlipX(v.flip);
      this.lastPos.set(e.id, { x: p.x, y: p.y + yOff });
      this.tintEnemy(e, v, frozen);
      this.drawBar(e, p.x, p.y + yOff - (v.big ? 80 : 44), v.big ? 110 : 56);
    }
  }

  private tintEnemy(e: Enemy, v: EnemyView, frozen: boolean) {
    const now = this.logic.time;
    if (frozen) {
      if (!v.ice)
        v.ice = this.add
          .image(0, 0, DEF.atlas, 'ice')
          .setDepth(v.img.depth + 1)
          .setAlpha(0.85);
      v.ice.setPosition(v.img.x, v.img.y).setScale(v.big ? 1.8 : 1);
    } else if (v.ice) {
      v.ice.destroy();
      v.ice = undefined;
    }
    if (e.dots.length) v.img.setTint(0xb8f59a);
    else if (now < e.slowUntil) v.img.setTint(0xa8e4ff);
    else if (now < e.vulnUntil) v.img.setTint(0xe0b0ff);
    else v.img.clearTint();
  }

  private drawBar(e: Enemy, x: number, y: number, w: number) {
    if (e.hp >= e.maxHp) return;
    const k = Math.max(0, e.hp / e.maxHp);
    this.bars.fillStyle(0x1d2b53, 0.85).fillRoundedRect(x - w / 2 - 2, y - 5, w + 4, 10, 4);
    this.bars
      .fillStyle(k > 0.5 ? 0x5bba47 : k > 0.25 ? 0xffc93c : 0xf2542d, 1)
      .fillRoundedRect(x - w / 2, y - 3, w * k, 6, 3);
  }

  private targetXY(id: number) {
    return this.lastPos.get(id);
  }

  /** 一次出手的画面：弹道飞过去，命中时爆一下。逻辑里伤害已经结算，这里只是演出。 */
  private shotFx(slot: number, type: WeaponId, level: number, targets: number[], splash?: number) {
    const from = this.slotXY(slot);
    const sy = from.y - 40;
    const tower = this.towers[slot];
    if (tower) {
      const k = this.towerScale(level);
      this.tweens.add({
        targets: tower,
        scaleX: k * 1.1,
        scaleY: k * 0.9,
        duration: 60,
        yoyo: true,
      });
    }
    if (this.fxCount > 120) return;
    const fly = (
      frame: string,
      id: number,
      ms: number,
      arc: number,
      onHit?: (x: number, y: number) => void,
      scale = 1,
    ) => {
      const to = this.targetXY(id);
      if (!to) return;
      const img = this.add.image(from.x, sy, DEF.atlas, frame).setDepth(50).setScale(scale);
      img.setRotation(Math.atan2(to.y - sy, to.x - from.x));
      this.fxCount++;
      const sx = from.x;
      this.tweens.addCounter({
        from: 0,
        to: 1,
        duration: ms / this.speed,
        onUpdate: (tw) => {
          const k = tw.getValue() ?? 0;
          const cur = this.targetXY(id) ?? to;
          const x = sx + (cur.x - sx) * k;
          const y = sy + (cur.y - sy) * k - Math.sin(k * Math.PI) * arc;
          if (arc) img.setRotation(img.rotation + 0.3);
          img.setPosition(x, y);
        },
        onComplete: () => {
          this.fxCount--;
          img.destroy();
          onHit?.(img.x, img.y);
        },
      });
    };
    switch (type) {
      case 'archer': {
        Sfx.play('arrow', { volume: 0.25, rate: 0.9 + Math.random() * 0.3 });
        const frame = level >= 5 ? 'arrow_fire' : 'arrow';
        targets.forEach((id, i) =>
          this.time.delayedCall((i * 40) / this.speed, () =>
            fly(frame, id, 170, 0, (x, y) =>
              burst(
                this,
                x,
                y,
                'fx-spark',
                3,
                {
                  tint: level >= 5 ? 0xff9f1c : 0xffffff,
                  lifespan: 220,
                  speed: { min: 40, max: 140 },
                },
                52,
              ),
            ),
          ),
        );
        break;
      }
      case 'cannon': {
        Sfx.play('cannon', { volume: 0.4, rate: 0.9 + Math.random() * 0.2 });
        const frame = level >= 5 ? 'ball_fire' : 'ball';
        const r = (splash ?? 0.06) * this.path.total;
        for (const id of targets) {
          fly(frame, id, 360, 90, (x, y) => {
            const b = this.add.image(x, y, DEF.atlas, 'boom').setDepth(52).setScale(0.2);
            this.tweens.add({
              targets: b,
              scale: (r * 2) / 128,
              alpha: 0,
              duration: 320,
              onComplete: () => b.destroy(),
            });
            if (level >= 5)
              burst(
                this,
                x,
                y,
                'fx-spark',
                8,
                { tint: [0xff9f1c, 0xf2542d], lifespan: 500, speed: { min: 40, max: 180 } },
                52,
              );
            if (level >= 6) this.cameras.main.shake(80, 0.003);
          });
        }
        break;
      }
      case 'frost': {
        Sfx.play('frost', { volume: 0.25 });
        if (level >= 7) {
          // 暴风雪：全场飘雪
          burst(
            this,
            this.scale.width / 2,
            this.oy + 420,
            DEF.atlas,
            18,
            {
              x: { min: -320, max: 320 },
              y: { min: -200, max: 200 },
              speed: { min: 20, max: 80 },
              lifespan: 900,
              scale: { start: 1.2, end: 0 },
            },
            55,
            'flake',
          );
        }
        for (const id of targets.slice(0, 6))
          fly('shard', id, 200, 0, (x, y) =>
            burst(
              this,
              x,
              y,
              DEF.atlas,
              4,
              { speed: { min: 30, max: 120 }, lifespan: 350 },
              52,
              'flake',
            ),
          );
        break;
      }
      case 'bolt': {
        Sfx.play('bolt', { volume: 0.25, rate: 0.9 + Math.random() * 0.3 });
        const pts = [
          { x: from.x, y: from.y - 70 },
          ...targets
            .map((id) => this.targetXY(id))
            .filter((p): p is { x: number; y: number } => !!p),
        ];
        this.zap(pts, level);
        break;
      }
      case 'venom': {
        Sfx.play('venom', { volume: 0.3 });
        const frame = level >= 5 ? 'glob_purple' : 'glob';
        for (const id of targets)
          fly(frame, id, 300, 60, (x, y) =>
            burst(
              this,
              x,
              y,
              'fx-dot',
              8,
              {
                tint: level >= 5 ? 0x9b4fd6 : 0x5bba47,
                speed: { min: 30, max: 120 },
                lifespan: 500,
              },
              52,
            ),
          );
        break;
      }
      case 'drum': {
        Sfx.play('drum', { volume: 0.35 });
        const ring = this.add
          .image(from.x, from.y, DEF.atlas, 'ring')
          .setDepth(48)
          .setScale(0.3)
          .setAlpha(0.9);
        ring.setTint(level >= 5 ? 0xffc93c : 0xffffff);
        this.tweens.add({
          targets: ring,
          scale: 2 + level * 0.3,
          alpha: 0,
          duration: 420,
          onComplete: () => ring.destroy(),
        });
        for (const id of targets) {
          const v = this.enemies.get(id);
          if (v)
            this.tweens.add({
              targets: v.img,
              angle: { from: -8, to: 8 },
              duration: 60,
              yoyo: true,
              onComplete: () => v.img.setAngle(0),
            });
        }
        break;
      }
    }
  }

  private zap(pts: Array<{ x: number; y: number }>, level: number) {
    const g = this.zaps;
    const draw = (alpha: number) => {
      g.clear();
      for (const [w, col] of [
        [10 + level, 0x7fd1f2],
        [4, 0xfff27a],
      ] as const) {
        g.lineStyle(w, col, alpha);
        g.beginPath();
        g.moveTo(pts[0]!.x, pts[0]!.y);
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1]!;
          const b = pts[i]!;
          for (let k = 1; k <= 4; k++) {
            const x = a.x + ((b.x - a.x) * k) / 4 + (k < 4 ? Phaser.Math.Between(-14, 14) : 0);
            const y = a.y + ((b.y - a.y) * k) / 4 + (k < 4 ? Phaser.Math.Between(-14, 14) : 0);
            g.lineTo(x, y);
          }
        }
        g.strokePath();
      }
    };
    draw(1);
    for (const p of pts.slice(1))
      burst(
        this,
        p.x,
        p.y,
        'fx-spark',
        3,
        { tint: 0xfff27a, lifespan: 200, speed: { min: 40, max: 160 } },
        52,
      );
    this.tweens.addCounter({
      from: 1,
      to: 0,
      duration: 160,
      onUpdate: (tw) => draw(tw.getValue() ?? 0),
      onComplete: () => g.clear(),
    });
  }

  // ───────────────────────── HUD / 结束

  private refreshHud() {
    this.race?.report(this.logic.kills * 10 + this.logic.wavesCleared * 200);
    this.coins.set(this.logic.coins);
    const price = this.logic.summonPrice;
    this.summonBtn.label.setText(`${t('qila.summon')}  ● ${fmtBig(price)}`);
    this.summonBtn.label.setScale(1);
    if (this.summonBtn.label.width > 280)
      this.summonBtn.label.setScale(280 / this.summonBtn.label.width);
    this.summonBtn.setEnabled(this.logic.coins >= price && this.logic.emptySlots.length > 0);
    const total = this.logic.wavesTotal;
    this.waveText.setText(
      this.endless
        ? t('td.waveN', { n: this.logic.waveIndex + 1 })
        : t('td.waveOf', { n: Math.min(total, this.logic.waveIndex + 1), m: total }),
    );
  }

  private outcome(won: boolean): OutcomeOpts {
    return {
      def: DEF,
      stage: this.stageN,
      endless: this.endless,
      won,
      stars: this.logic.stars,
      progress: this.logic.progress,
      waves: this.logic.wavesCleared,
      score: this.logic.score,
      revives: this.revives,
      canRevive: sdkReady() && this.revives < MAX_REVIVES && canGet('revive'),
      onRevive: () => this.doRevive(),
      onSkip: () => undefined,
    };
  }

  private finish(won: boolean) {
    if (this.ended) return;
    this.ended = true;
    if (this.race) {
      this.race.finish(this.logic.kills * 10 + this.logic.wavesCleared * 200);
      return;
    }
    this.dragFrom = -1;
    this.highlights.forEach((h) => h.setVisible(false));
    this.time.delayedCall(won ? 500 : 650, () => {
      const o = this.outcome(won);
      if (!won && o.canRevive) showRevive(this, o);
      else showResult(this, o);
    });
  }

  private doRevive() {
    this.revives++;
    this.logic.revive();
    this.ended = false;
    for (const [id, v] of this.enemies) {
      if (!this.logic.enemies.some((e) => e.id === id)) {
        burst(this, v.img.x, v.img.y, 'fx-spark', 6, { tint: [0xffc93c, 0xffffff] }, 50);
        v.img.destroy();
        v.ice?.destroy();
        this.enemies.delete(id);
      }
    }
    this.hearts.forEach((h) => h.setFrame('heart'));
    floatText(this, this.scale.width / 2, this.scale.height * 0.4, t('common.revived'), {
      size: 72,
      color: '#5BBA47',
    });
  }
}
