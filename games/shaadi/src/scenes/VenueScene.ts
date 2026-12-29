/**
 * 主页 = 婚礼场景：当前章的场景背景 + 已摆好的装修（layout.json 的位置、层次、镜像），环境动画，
 * 顶部资源条，当前装修任务卡（花星星 "Sajao!" / Sun 直接完成），完成时镜头推近 + 弹出 + 对白 + 风格选择，
 * 章末庆祝 + 剧情 + 奖励 + 新生成器 + 下一章过场。底部：去棋盘、每日礼物、每日任务、好友对战、换风格。
 */
import Phaser from 'phaser';
import { Sfx } from '../../../_kit/src/audio';
import { CREAM, fadeIn, goto, INK } from '../../../_kit/src/fx';
import {
  bigWin,
  flyTo,
  impact,
  isReducedMotion,
  punch,
  ring,
  vignette,
} from '../../../_kit/src/fx2';
import { num, t } from '../../../_kit/src/i18n';
import { roomFromUrl } from '../../../_kit/src/party';
import { autoJoin, openFriendsBattle, registerParty } from '../../../_kit/src/partyui';
import {
  label,
  makeButton,
  soundButton,
  spendButton,
  moreGamesPill,
  toast,
} from '../../../_kit/src/ui';
import type { GameEvent } from '../logic/game';
import { CHAPTER_COUNT, STYLES, isBuilt, type DecorTask } from '../logic/story';
import { TASKS_PER_CHAPTER, type ChainId } from '../logic/items';
import { buySun, game, markDirty, reportProgress, sunLeft, sunShown, today } from '../state';
import {
  ATLAS,
  GOLD_N,
  MAROON,
  chapterName,
  decorName,
  genName,
  ink,
  placeName,
  popup,
  rewardRow,
  roundButton,
  type RoundBtn,
} from './art';
import { buildAmbient } from './ambient';
import { LAYOUT, chapterLoaded, loadChapter, releaseChapters, type Piece } from './assets';
import { playDialog, storyLines } from './dialog';
import { Finger } from './finger';
import { Hud } from './hud';
import { dailyPopup, questsPopup, questsReady, unlockShow } from './popups';
import { flyEvents, giftItems } from './rewards';

interface PieceView {
  piece: Piece;
  img: Phaser.GameObjects.Image;
  mirror?: Phaser.GameObjects.Image;
}

export class VenueScene extends Phaser.Scene {
  private chapter = 1;
  private world!: Phaser.GameObjects.Container;
  private s = 1;
  private pieces = new Map<string, PieceView>();
  private ghost: Phaser.GameObjects.Container | null = null;
  private amb: { destroy(): void; setVisible(v: boolean): void } | null = null;
  private hud!: Hud;
  private ui: Phaser.GameObjects.GameObject[] = [];
  private card!: Phaser.GameObjects.Container;
  private titleC!: Phaser.GameObjects.Container;
  private finger!: Finger;
  private btns = {} as Record<'daily' | 'quests' | 'battle' | 'styles', RoundBtn>;
  private playBtn!: Phaser.GameObjects.Container;
  private sajaoBtn: Phaser.GameObjects.Container | null = null;
  private busy = false;
  /** 欣赏模式：界面收起 */
  private admire = false;
  /** 打开中的每日礼物弹窗（装修开始时先收起，免得压在对白下） */
  private dailyPop: { close: (then?: () => void) => void } | null = null;
  private styleMode = false;

  constructor() {
    super('Menu');
  }

  create() {
    registerParty({
      gameId: 'shaadi',
      menu: 'Menu',
      play: 'Duel',
      background: (s) => {
        const { width: W, height: H } = s.scale;
        s.add
          .image(W / 2, 0, 'bg_board')
          .setOrigin(0.5, 0)
          .setScale(W / 720);
        s.add.rectangle(0, 0, W, H, 0x2a0a18, 0.45).setOrigin(0);
      },
    });
    if (autoJoin(this, roomFromUrl())) return;
    const g = game();
    this.busy = false;
    this.admire = false;
    this.styleMode = false;
    this.pieces = new Map();
    this.ui = [];
    this.ghost = null;
    this.amb = null;
    this.chapter = g.story.chapter;
    fadeIn(this);
    Sfx.music('music_venue', 0.32);
    const { width: W, height: H } = this.scale;
    this.s = Math.max(W / 720, H / 1280);
    this.world = this.add.container(W / 2, H / 2).setDepth(1);
    vignette(this, { strength: 0.2, depth: 600 });

    this.hud = new Hud(this, 46, { onEnergy: () => toast(this, t('shaadi.energyTip')) });
    this.ui.push(this.hud.c);
    const sb = soundButton(this, 48, 46, 68).setDepth(710);
    this.ui.push(sb);
    const sp = moreGamesPill(this, W - 210, 112);
    sp.setScale(0.8);
    this.ui.push(sp);

    this.finger = new Finger(this);
    this.makeButtons();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => markDirty());

    const start = () => {
      this.buildWorld();
      this.makeTitle();
      this.makeCard();
      releaseChapters(this, this.chapter);
      this.refreshButtons();
      this.time.addEvent({ delay: 1000, loop: true, callback: () => this.tick() });
      reportProgress();
      void this.onEnter();
    };
    if (chapterLoaded(this, this.chapter)) start();
    else {
      const tx = label(this, W / 2, H / 2, t('common.loading'), { size: 36, color: CREAM });
      loadChapter(this, this.chapter, () => {
        tx.destroy();
        start();
      });
    }

    (window as unknown as { __shaadi?: object }).__shaadi = {
      scene: this,
      game: g,
      sajao: () => this.sajao(false),
      styles: (id: string) => this.openStyles(id),
    };
  }

  // ───────── 场景 ─────────

  /** 场景坐标 → 屏幕坐标 */
  private map(x: number, y: number) {
    const { width: W, height: H } = this.scale;
    return { x: W / 2 + (x - 360) * this.s, y: H / 2 + (y - 640) * this.s };
  }

  private buildWorld() {
    const g = game();
    const ch = this.chapter;
    const data = LAYOUT.chapters[String(ch)]!;
    this.world.removeAll(true);
    this.pieces.clear();
    this.world.setScale(this.s).setPosition(this.scale.width / 2, this.scale.height / 2);
    const bg = this.add.image(0, 0, `venue_${ch}`);
    // 点场景空白处：收起/显示界面，好好欣赏布置（下方的装修件会被任务卡挡住）
    bg.setInteractive().on('pointerup', (ptr: Phaser.Input.Pointer) => {
      if (this.busy || ptr.getDistance() > 20) return;
      this.admire = !this.admire;
      this.setUiVisible(!this.admire);
      if (this.admire) toast(this, t('shaadi.tapToShow'));
    });
    this.world.add(bg);
    const sorted = data.pieces.slice().sort((a, b) => a.depth - b.depth);
    const cur = g.story.chapter === ch ? g.currentTask() : null;
    for (const p of sorted) {
      const piece = Number(p.id.split('_')[1]);
      // 正在看的不是当前章（章末演出时）= 这一章全摆好了
      const built = g.story.chapter !== ch || isBuilt(g.story, ch, piece);
      if (built) {
        this.addPiece(p, g.story.styles[p.id] ?? 0);
      } else if (cur && cur.id === p.id) {
        this.makeGhost(p);
      }
    }
    this.amb?.destroy();
    this.amb = buildAmbient(this, data.ambient, {
      map: (x, y) => this.map(x, y),
      scale: this.s,
      piece: (id) => this.pieces.get(id)?.img ?? null,
      coveredBy: (x, y) => {
        for (const v of this.pieces.values()) {
          const p = v.piece;
          for (const c of [p, p.mirror ? { ...p, ...p.mirror } : null]) {
            if (c && Math.abs(x - c.x) <= p.w / 2 && Math.abs(y - c.y) <= p.h / 2) return p.id;
          }
        }
        return null;
      },
      depth: 3,
    });
  }

  private addPiece(p: Piece, style: number, pop = false): PieceView {
    const frame = `${p.id}_${style}`;
    const img = this.add.image(p.x - 360, p.y - 640, `c${this.chapter}`, frame);
    img.setData('scene', { x: p.x, y: p.y });
    const v: PieceView = { piece: p, img };
    // 按 depth 插到合适的位置（背景是第 0 个）
    const list = this.world.list as Phaser.GameObjects.Image[];
    let idx = list.length;
    for (let i = 1; i < list.length; i++) {
      const d = list[i]!.getData('depth') as number | undefined;
      if (d !== undefined && d > p.depth) {
        idx = i;
        break;
      }
    }
    img.setData('depth', p.depth);
    this.world.addAt(img, idx);
    if (p.mirror) {
      const m = this.add
        .image(p.mirror.x - 360, p.mirror.y - 640, `c${this.chapter}`, frame)
        .setFlipX(true);
      m.setData('depth', p.depth);
      m.setData('scene', { x: p.mirror.x, y: p.mirror.y });
      this.world.addAt(m, idx + 1);
      v.mirror = m;
    }
    for (const im of [img, v.mirror]) {
      if (!im) continue;
      im.setInteractive({ pixelPerfect: true, alphaTolerance: 40, useHandCursor: true } as never);
      im.on('pointerup', () => {
        if (this.busy) return;
        if (this.styleMode) this.openStyles(p.id);
        else this.tapPiece(p.id);
      });
    }
    this.pieces.set(p.id, v);
    if (pop) {
      for (const im of [img, v.mirror]) {
        if (!im) continue;
        im.setScale(0.2).setAlpha(0);
        this.tweens.add({
          targets: im,
          scale: 1,
          alpha: 1,
          duration: 520,
          ease: 'Back.Out',
          easeParams: [2.4],
        });
      }
    }
    return v;
  }

  /** 当前任务的位置：白色剪影呼吸 + 星星牌 */
  private makeGhost(p: Piece) {
    this.ghost?.destroy();
    const c = this.add.container(0, 0);
    const frames = [
      { x: p.x, y: p.y, flip: false },
      ...(p.mirror ? [{ ...p.mirror, flip: true }] : []),
    ];
    for (const f of frames) {
      const img = this.add
        .image(f.x - 360, f.y - 640, `c${this.chapter}`, `${p.id}_0`)
        .setFlipX(f.flip);
      img.setTintFill(0xfff1c4).setAlpha(0.3);
      c.add(img);
      this.tweens.add({
        targets: img,
        alpha: 0.5,
        duration: 900,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    }
    const tag = this.add.container(p.x - 360, p.y - 640);
    const g = this.add.graphics();
    g.fillStyle(0x1d2b53, 1).fillCircle(0, 0, 34);
    g.fillStyle(MAROON, 1).fillCircle(0, 0, 30);
    g.lineStyle(3, GOLD_N, 1).strokeCircle(0, 0, 26);
    tag.add([g, this.add.image(0, -1, ATLAS, 'ic_star').setScale(0.48)]);
    this.tweens.add({
      targets: tag,
      y: tag.y - 12,
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    tag.setSize(80, 80).setInteractive({ useHandCursor: true });
    tag.on('pointerup', () => this.pulseCard());
    c.add(tag);
    this.world.add(c);
    this.ghost = c;
  }

  // ───────── UI ─────────

  private makeTitle() {
    const W = this.scale.width;
    this.titleC?.destroy();
    const g = game();
    const c = this.add.container(W / 2, 150).setDepth(650);
    const board = this.add.image(0, 0, ATLAS, 'title_board').setScale(0.74);
    const season = g.story.season > 1 ? `${t('shaadi.season', { n: g.story.season })} · ` : '';
    const tl = label(
      this,
      0,
      6,
      `${season}${t('shaadi.chapterN', { n: this.chapter })} · ${chapterName(this.chapter)}`,
      {
        size: 30,
        color: '#FFF4DC',
        strokeThickness: 6,
        maxWidth: 300,
      },
    );
    c.add([board, tl]);
    // 8 颗进度点
    const done = g.story.chapter === this.chapter ? g.story.task : TASKS_PER_CHAPTER;
    for (let i = 0; i < TASKS_PER_CHAPTER; i++) {
      const x = (i - 3.5) * 30;
      const dot = this.add.image(x, 62, ATLAS, 'ic_star').setScale(0.3);
      if (i >= done) dot.setTint(0x5a4a6a).setAlpha(0.8);
      c.add(dot);
    }
    c.add(ink(this, 0, 92, placeName(this.chapter), 20, '#FFF4DC').setStroke(INK, 4));
    this.titleC = c;
    this.ui.push(c);
  }

  private makeCard() {
    const { width: W, height: H } = this.scale;
    this.card?.destroy();
    this.sajaoBtn = null;
    const g = game();
    const task = g.currentTask();
    const showing = g.story.chapter === this.chapter;
    const cw = W - 40;
    const ch = 176;
    const c = this.add.container(W / 2, H - 290).setDepth(660);
    const bg = this.add.graphics();
    bg.fillStyle(0x1d2b53, 0.3).fillRoundedRect(-cw / 2 + 6, -ch / 2 + 10, cw, ch, 30);
    bg.fillStyle(0x1d2b53, 1).fillRoundedRect(-cw / 2 - 3, -ch / 2 - 3, cw + 6, ch + 6, 32);
    bg.fillGradientStyle(0xfff8ea, 0xfff8ea, 0xf6e2c2, 0xf6e2c2, 1).fillRoundedRect(
      -cw / 2,
      -ch / 2,
      cw,
      ch,
      30,
    );
    bg.lineStyle(3, GOLD_N, 1).strokeRoundedRect(-cw / 2 + 7, -ch / 2 + 7, cw - 14, ch - 14, 24);
    c.add(bg);
    if (!showing) {
      this.card = c;
      return;
    }
    // 缩略图
    const thumbBg = this.add.graphics();
    thumbBg.fillStyle(MAROON, 1).fillRoundedRect(-cw / 2 + 20, -ch / 2 + 20, 136, 136, 22);
    thumbBg.lineStyle(3, GOLD_N, 1).strokeRoundedRect(-cw / 2 + 25, -ch / 2 + 25, 126, 126, 18);
    c.add(thumbBg);
    const th = this.add.image(
      -cw / 2 + 88,
      -ch / 2 + 88,
      `c${this.chapter}`,
      `${task.id}_${task.style}`,
    );
    th.setScale(Math.min(116 / th.width, 116 / th.height, 1));
    c.add(th);
    const tx0 = -cw / 2 + 176;
    c.add(ink(this, tx0, -46, decorName(task.id), 32, INK, 280).setOrigin(0, 0.5));
    c.add(
      ink(
        this,
        tx0,
        -8,
        t('shaadi.task', { n: task.piece, max: TASKS_PER_CHAPTER }),
        21,
        '#7a1f3d',
      ).setOrigin(0, 0.5),
    );
    // 星星进度
    const have = g.stars;
    const k = Math.min(1, have / task.cost);
    const bw = 220;
    const bar = this.add.graphics();
    bar.fillStyle(0x1d2b53, 1).fillRoundedRect(tx0, 22, bw, 30, 15);
    bar.fillStyle(0x4a2a4e, 1).fillRoundedRect(tx0 + 3, 25, bw - 6, 24, 12);
    if (k > 0)
      bar
        .fillGradientStyle(0xffe27a, 0xffe27a, 0xffb627, 0xffb627, 1)
        .fillRoundedRect(tx0 + 3, 25, Math.max(24, (bw - 6) * k), 24, 12);
    c.add(bar);
    c.add(this.add.image(tx0 + 2, 37, ATLAS, 'ic_star').setScale(0.42));
    c.add(
      label(this, tx0 + bw / 2 + 8, 37, `${num(Math.min(have, task.cost))}/${num(task.cost)}`, {
        size: 20,
        color: '#FFFFFF',
        strokeThickness: 4,
      }),
    );
    // 按钮
    const can = g.canDecorate();
    const bx = cw / 2 - 112;
    const btn = makeButton(
      this,
      bx,
      -28,
      can ? t('shaadi.sajao') : t('shaadi.getStars'),
      () => (can ? this.sajao(false) : this.toBoard()),
      { width: 196, height: 84, fontSize: 30, style: can ? 'primary' : 'secondary' },
    );
    c.add(btn);
    this.sajaoBtn = btn;
    if (can) {
      this.tweens.add({
        targets: btn,
        scale: 1.06,
        duration: 520,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    }
    if (sunShown('skip_level')) {
      const sb = spendButton(this, bx, 46, 'skip_level', undefined, () => this.sajao(true), {
        text: t('shaadi.skipNow'),
        width: 196,
        height: 56,
        fontSize: 20,
        style: 'secondary',
      });
      c.add(sb);
    }
    c.setY(H - 290 + 40).setAlpha(0);
    this.tweens.add({ targets: c, y: H - 290, alpha: 1, duration: 360, ease: 'Back.Out' });
    this.card = c;
    this.ui.push(c);
  }

  private pulseCard() {
    this.tweens.add({
      targets: this.card,
      scale: { from: 1.06, to: 1 },
      duration: 300,
      ease: 'Back.Out',
    });
    Sfx.play('tap', { volume: 0.5 });
  }

  private makeButtons() {
    const { width: W, height: H } = this.scale;
    const y = H - 104;
    this.playBtn = makeButton(this, W / 2, y, t('common.play'), () => this.toBoard(), {
      width: 260,
      height: 112,
      icon: 'btn_play',
      fontSize: 44,
    }).setDepth(670);
    this.ui.push(this.playBtn);
    const mk = (
      key: 'daily' | 'quests' | 'battle' | 'styles',
      x: number,
      frame: string,
      text: string,
      fn: () => void,
      atlas?: string,
    ) => {
      const b = roundButton(this, x, y - 8, frame, text, fn, { size: 88, atlas });
      b.setDepth(670);
      this.btns[key] = b;
      this.ui.push(b);
    };
    mk('daily', 64, 'wrap', t('shaadi.btn.daily'), () => this.openDaily());
    mk('quests', 166, 'card', t('shaadi.btn.quests'), () => this.openQuests());
    mk('battle', W - 166, 'tool_swap', t('shaadi.btn.battle'), () => this.openBattle());
    mk('styles', W - 64, 'tool_wand', t('shaadi.btn.styles'), () => this.toggleStyleMode());
    // 任务按钮：卡片 + 勾
    const q = this.btns.quests;
    q.icon.setScale(0.36);
    q.addAt(this.add.image(10, 8, ATLAS, 'tick').setScale(0.62), q.list.indexOf(q.icon) + 1);
  }

  private refreshButtons() {
    const g = game();
    this.btns.daily.setBadge(g.dailyStatus(today()).canClaim);
    this.btns.quests.setBadge(questsReady());
    if (g.dailyStatus(today()).canClaim) this.btns.daily.setGlow(true);
    else this.btns.daily.setGlow(false);
  }

  private setUiVisible(v: boolean, ms = 260) {
    for (const o of this.ui) {
      const go = o as Phaser.GameObjects.Container;
      if (!go.active) continue;
      this.tweens.killTweensOf(go);
      if (v) go.setVisible(true);
      this.tweens.add({
        targets: go,
        alpha: v ? 1 : 0,
        duration: ms,
        onComplete: () => {
          if (!v) go.setVisible(false);
        },
      });
    }
    if (v) this.admire = false;
    if (!v) this.finger.hide();
  }

  // ───────── 进入场景 ─────────

  private async onEnter() {
    const g = game();
    const key = `intro_${g.story.season}_${g.story.chapter}`;
    // 全新玩家第一次进来先不讲故事（要点五下才能开始玩，广告进来的人等不了）：
    // 手指直接指「开始」，合成教学做完、带着星星回来装修第一件之前再讲
    const fresh = g.story.season === 1 && g.story.chapter === 1 && (g.flags.tut ?? 0) < 3;
    if (!g.flags[key] && g.story.task === 0 && !fresh) {
      g.flags[key] = 1;
      markDirty();
      this.busy = true;
      await this.wait(500);
      await playDialog(
        this,
        storyLines(`story.${g.story.season > 1 ? 's2.' : ''}c${g.story.chapter}_intro`),
      );
      this.busy = false;
    }
    // 每天第一次进来：自动弹每日礼物（教程走完之后）
    if (
      (g.flags.tut ?? 0) >= 5 &&
      g.dailyStatus(today()).canClaim &&
      !this.registry.get('dailyShown')
    ) {
      this.registry.set('dailyShown', 1);
      this.openDaily();
    }
    this.guide();
  }

  private guide() {
    const g = game();
    const tut = g.flags.tut ?? 0;
    const f = this.finger;
    if (tut < 3) {
      f.tap(this.playBtn.x, this.playBtn.y, 'play');
      f.say(t('shaadi.tut.play'), (this.card?.y ?? this.playBtn.y) - 150);
    } else if (tut < 5 && g.canDecorate() && this.sajaoBtn) {
      const p = this.card;
      f.tap(p.x + this.sajaoBtn.x, p.y + this.sajaoBtn.y, 'sajao');
      f.say(t('shaadi.tut.sajao'), p.y - 150);
      if (tut < 4) {
        g.flags.tut = 4;
        markDirty();
      }
    } else f.hide();
  }

  private wait(ms: number) {
    return new Promise<void>((r) => this.time.delayedCall(ms, r));
  }

  // ───────── 装修 ─────────

  private toBoard() {
    if (this.busy) return;
    goto(this, 'Board');
  }

  private async sajao(free: boolean) {
    if (this.busy) return;
    const g = game();
    const task: DecorTask = g.currentTask();
    let events: GameEvent[] | null = null;
    if (free) {
      events = await buySun(this, 'skip_level', { style: 0 });
    } else {
      const r = g.decorate(0);
      if (!r.ok) {
        toast(this, t('shaadi.needStars', { n: task.cost - g.stars }));
        return;
      }
      events = r.events;
    }
    if (!events) return;
    markDirty();
    this.busy = true;
    this.dailyPop?.close();
    this.dailyPop = null;
    this.finger.hide();
    if ((g.flags.tut ?? 0) < 5) {
      g.flags.tut = 5;
      markDirty();
    }
    const p = LAYOUT.chapters[String(this.chapter)]!.pieces.find((x) => x.id === task.id)!;
    const at = this.map(p.x, p.y);
    // 星星从计数器飞到装修位置
    if (!free) {
      this.hud.sync(true, 'stars');
      await new Promise<void>((res) =>
        flyTo(this, this.hud.target('stars'), at, {
          texture: ATLAS,
          frame: 'ic_star',
          count: 8,
          size: 44,
          ms: 520,
          depth: 960,
          onEach: (i) => i % 2 === 0 && Sfx.play('star', { volume: 0.4, rate: 1 + i * 0.05 }),
          onDone: () => res(),
        }),
      );
    }
    this.setUiVisible(false);
    this.amb?.setVisible(false);
    await this.focus(p, 1.35);
    this.ghost?.destroy();
    this.ghost = null;
    // 弹出：Back.Out + 闪光粒子 + 音效
    const v = this.addPiece(p, 0, true);
    Sfx.play('decor', { volume: 0.9 });
    const w = this.worldToScreen(p.x, p.y);
    impact(this, w.x, w.y, { color: GOLD_N, power: 1.4, depth: 900 });
    this.time.delayedCall(160, () =>
      ring(this, w.x, w.y, { color: 0xffffff, from: 40, to: 260, ms: 600, depth: 900 }),
    );
    if (v.mirror) {
      const m = this.worldToScreen(p.mirror!.x, p.mirror!.y);
      impact(this, m.x, m.y, { color: GOLD_N, power: 1, depth: 900, noShake: true });
    }
    await this.wait(700);
    await playDialog(this, storyLines(task.textKey), { happy: true });
    // 风格选择（第一次摆上时）
    await this.pickStyle(task.id, true);
    reportProgress();
    const chDone = events.find((e) => e.t === 'chapterDone') as
      Extract<GameEvent, { t: 'chapterDone' }> | undefined;
    const unlocks = events.filter((e) => e.t === 'unlock') as Array<
      Extract<GameEvent, { t: 'unlock' }>
    >;
    if (chDone) {
      await this.chapterEnd(
        chDone,
        events,
        unlocks.map((u) => u.chain),
      );
      return;
    }
    await this.unfocus();
    this.amb?.destroy();
    this.amb = null;
    this.buildWorld();
    for (const u of unlocks) await unlockShow(this, u.chain);
    if (unlocks.length)
      toast(this, t('shaadi.unlock.onBoard', { gen: genName(unlocks[0]!.chain) }), 2400);
    this.makeTitle();
    this.makeCard();
    this.setUiVisible(true);
    this.hud.sync(true);
    flyEvents(
      this,
      this.hud,
      events.filter((e) => e.t !== 'stars'),
      this.map(360, 640),
    );
    this.refreshButtons();
    this.busy = false;
    this.guide();
  }

  private worldToScreen(x: number, y: number) {
    const w = this.world;
    return { x: w.x + (x - 360) * w.scaleX, y: w.y + (y - 640) * w.scaleY };
  }

  /** 镜头推近：把整个场景容器放大，让 (p.x, p.y) 落在屏幕上半部的中间 */
  private focus(p: { x: number; y: number }, zoom: number) {
    const { width: W, height: H } = this.scale;
    const s = this.s * zoom;
    const tx = W / 2 - (p.x - 360) * s;
    const ty = H * 0.4 - (p.y - 640) * s;
    // 不让画面边缘露出来
    const halfW = (720 * s) / 2;
    const halfH = (1280 * s) / 2;
    const cx = Phaser.Math.Clamp(tx, W - halfW, halfW);
    const cy = Phaser.Math.Clamp(ty, H - halfH, halfH);
    return new Promise<void>((res) =>
      this.tweens.add({
        targets: this.world,
        x: cx,
        y: cy,
        scale: s,
        duration: isReducedMotion() ? 10 : 650,
        ease: 'Cubic.InOut',
        onComplete: () => res(),
      }),
    );
  }

  private unfocus() {
    const { width: W, height: H } = this.scale;
    return new Promise<void>((res) =>
      this.tweens.add({
        targets: this.world,
        x: W / 2,
        y: H / 2,
        scale: this.s,
        duration: isReducedMotion() ? 10 : 600,
        ease: 'Cubic.InOut',
        onComplete: () => {
          this.amb?.setVisible(true);
          res();
        },
      }),
    );
  }

  private tapPiece(id: string) {
    Sfx.play('tap', { volume: 0.5 });
    const v = this.pieces.get(id);
    if (!v) return;
    this.tweens.add({
      targets: [v.img, v.mirror].filter(Boolean),
      scaleY: { from: 0.94, to: 1 },
      scaleX: { from: 1.05, to: 1 },
      duration: 320,
      ease: 'Back.Out',
    });
    this.openStyles(id);
  }

  private toggleStyleMode() {
    if (this.busy) return;
    const built = [...this.pieces.values()];
    if (!built.length) return toast(this, t('shaadi.styles.none'));
    this.styleMode = !this.styleMode;
    this.btns.styles.setGlow(this.styleMode);
    if (this.styleMode) {
      toast(this, t('shaadi.styles.pick'));
      for (const v of built) {
        const p = this.worldToScreen(v.piece.x, v.piece.y);
        ring(this, p.x, p.y, { color: GOLD_N, from: 20, to: 90, ms: 700, depth: 640 });
      }
    }
  }

  private async openStyles(id: string) {
    if (this.busy) return;
    this.busy = true;
    this.styleMode = false;
    this.btns.styles.setGlow(false);
    const p = this.pieces.get(id)?.piece;
    if (!p) {
      this.busy = false;
      return;
    }
    this.setUiVisible(false);
    this.amb?.setVisible(false);
    await this.focus(p, 1.25);
    await this.pickStyle(id, false);
    await this.unfocus();
    this.setUiVisible(true);
    this.makeCard();
    this.busy = false;
  }

  /** 底部风格选择条：三个缩略图，点了实时预览；✓ 确认 */
  private pickStyle(id: string, first: boolean): Promise<void> {
    return new Promise((resolve) => {
      const { width: W, height: H } = this.scale;
      const g = game();
      const v = this.pieces.get(id);
      if (!v) return resolve();
      const sheet = this.add.container(W / 2, H + 260).setDepth(1100);
      const sw = Math.min(W - 30, 700);
      const sh = 420;
      const bg = this.add.graphics();
      bg.fillStyle(0x1d2b53, 1).fillRoundedRect(-sw / 2 - 3, -sh / 2 - 3, sw + 6, sh + 6, 34);
      bg.fillGradientStyle(0xfff8ea, 0xfff8ea, 0xf3dcb8, 0xf3dcb8, 1).fillRoundedRect(
        -sw / 2,
        -sh / 2,
        sw,
        sh,
        32,
      );
      bg.lineStyle(3, GOLD_N, 1).strokeRoundedRect(-sw / 2 + 8, -sh / 2 + 8, sw - 16, sh - 16, 26);
      sheet.add(bg);
      sheet.add(
        ink(
          this,
          0,
          -sh / 2 + 40,
          first ? t('shaadi.styles.first') : t('shaadi.styles.title'),
          28,
          INK,
          sw - 60,
        ),
      );
      sheet.add(ink(this, 0, -sh / 2 + 76, decorName(id), 22, '#7a1f3d'));
      let cur = g.story.styles[id] ?? 0;
      const frames: Phaser.GameObjects.Graphics[] = [];
      const cards: Phaser.GameObjects.Image[] = [];
      const apply = (st: number) => {
        cur = st;
        const r = g.setStyle(id, st);
        if (r.ok) markDirty();
        const fr = `${id}_${st}`;
        for (const im of [v.img, v.mirror]) {
          if (!im) continue;
          im.setFrame(fr);
          this.tweens.add({
            targets: im,
            scale: { from: 0.9, to: 1 },
            duration: 300,
            ease: 'Back.Out',
          });
        }
        const w = this.worldToScreen(v.piece.x, v.piece.y);
        ring(this, w.x, w.y, { color: GOLD_N, from: 30, to: 180, ms: 420, depth: 900 });
        Sfx.play('swap', { volume: 0.6, rate: 1 + st * 0.08 });
        frames.forEach((f, i) => f.setVisible(i === st));
        const c = cards[st];
        if (c) punch(c, 0.12);
      };
      const tw = Math.min(196, (sw - 80) / 3);
      const th = 168;
      const cy = -8;
      for (let st = 0; st < STYLES; st++) {
        const x = (st - 1) * (tw + 22);
        const box = this.add.graphics();
        box
          .fillStyle(0x1d2b53, 1)
          .fillRoundedRect(x - tw / 2 - 3, cy - th / 2 - 3, tw + 6, th + 6, 22);
        box.fillStyle(MAROON, 1).fillRoundedRect(x - tw / 2, cy - th / 2, tw, th, 20);
        box
          .fillStyle(0xffffff, 0.08)
          .fillRoundedRect(x - tw / 2 + 6, cy - th / 2 + 6, tw - 12, th / 2 - 6, 16);
        const sel = this.add.graphics();
        sel
          .lineStyle(6, GOLD_N, 1)
          .strokeRoundedRect(x - tw / 2 - 7, cy - th / 2 - 7, tw + 14, th + 14, 25);
        sel.setVisible(st === cur);
        frames.push(sel);
        const im = this.add.image(x, cy, `c${this.chapter}`, `${id}_${st}`);
        // 细长的装修件（柱子花环之类）缩略图只截上半段，否则细成一条线看不清
        const bw = tw - 24;
        const bh = th - 24;
        let fw = im.width;
        let fh = im.height;
        if (fh / fw > (bh / bw) * 1.6) {
          fh = Math.min(fh, (fw * bh) / bw);
          im.setCrop(0, 0, fw, fh).setOrigin(0.5, 0);
        } else if (fw / fh > (bw / bh) * 1.6) {
          const cw = Math.min(fw, (fh * bw) / bh);
          im.setCrop((fw - cw) / 2, 0, cw, fh);
          fw = cw;
        }
        const k = Math.min(bw / fw, bh / fh, 1.4);
        im.setScale(k);
        if (im.originY === 0) im.y = cy - (fh * k) / 2;
        const hit = this.add.zone(x, cy, tw, th).setInteractive({ useHandCursor: true });
        hit.on('pointerup', () => apply(st));
        cards.push(im);
        sheet.add([box, sel, hit, im]);
        sheet.add(
          label(this, x - tw / 2 + 22, cy - th / 2 + 22, String(st + 1), {
            size: 24,
            color: '#FFE27A',
            strokeThickness: 6,
          }),
        );
      }
      const ok = makeButton(
        this,
        0,
        sh / 2 - 66,
        t('common.ok'),
        () => {
          Sfx.play('star', { volume: 0.6 });
          this.tweens.add({
            targets: sheet,
            y: H + 260,
            duration: 260,
            ease: 'Cubic.In',
            onComplete: () => {
              sheet.destroy();
              resolve();
            },
          });
        },
        { width: 260, height: 84, fontSize: 34 },
      );
      sheet.add(ok);
      this.tweens.add({ targets: sheet, y: H - sh / 2 - 20, duration: 360, ease: 'Back.Out' });
    });
  }

  // ───────── 章末 ─────────

  private async chapterEnd(
    e: Extract<GameEvent, { t: 'chapterDone' }>,
    events: GameEvent[],
    unlocks: ChainId[],
  ) {
    const { width: W, height: H } = this.scale;
    await this.unfocus();
    this.amb?.destroy();
    this.amb = null;
    this.buildWorld();
    Sfx.play('chapter', { volume: 0.9 });
    const win = bigWin(this, {
      stars: 3,
      y: H * 0.36,
      depth: 1000,
      onStar: (i) => Sfx.play('star', { rate: 1 + i * 0.12 }),
    });
    const ttl = label(
      this,
      W / 2,
      H * 0.36 + 120,
      t('shaadi.chapterDone', { name: chapterName(e.chapter) }),
      {
        size: 52,
        color: '#FFE27A',
        strokeThickness: 10,
        maxWidth: W - 60,
      },
    ).setDepth(1001);
    ttl.setScale(0);
    this.tweens.add({ targets: ttl, scale: 1, delay: 500, duration: 400, ease: 'Back.Out' });
    reportProgress(true);
    await this.wait(2600);
    win.destroy();
    this.tweens.add({ targets: ttl, alpha: 0, duration: 300, onComplete: () => ttl.destroy() });
    await playDialog(this, storyLines(e.textKey), { happy: true });
    // 奖励
    await new Promise<void>((res) => {
      const p = popup(this, 600, 560, t('shaadi.chapterReward'), { noClose: true });
      const items = giftItems(e.reward as never);
      const row = rewardRow(this, items, 66);
      row.setPosition(0, -110);
      p.panel.add(row);
      const gens = events.filter((x) => x.t === 'genLevel') as Array<
        Extract<GameEvent, { t: 'genLevel' }>
      >;
      if (gens.length) {
        p.panel.add(
          ink(this, 0, 10, t('shaadi.genUp', { lv: gens[0]!.level }), 28, '#7a1f3d')
            .setWordWrapWidth(480)
            .setAlign('center'),
        );
        gens.slice(0, 5).forEach((gl, i) => {
          const im = this.add
            .image((i - (Math.min(5, gens.length) - 1) / 2) * 96, 96, ATLAS, `gen_${gl.chain}`)
            .setScale(0.55);
          p.panel.add(im);
        });
      }
      p.panel.add(
        makeButton(this, 0, 220, t('shaadi.collect'), () => p.close(() => res()), {
          width: 320,
          height: 88,
        }),
      );
    });
    this.hud.sync(true);
    flyEvents(
      this,
      this.hud,
      events.filter((x) => x.t !== 'stars'),
      { x: W / 2, y: H / 2 },
    );
    for (const c of unlocks) await unlockShow(this, c);
    const season = events.find((x) => x.t === 'seasonStart') as
      Extract<GameEvent, { t: 'seasonStart' }> | undefined;
    await this.nextChapter(season?.season);
  }

  /** 幕布合上 → 换章 → 幕布拉开 + 标题卡 + 开场对白 */
  private async nextChapter(newSeason?: number) {
    const { width: W, height: H } = this.scale;
    const g = game();
    const next = g.story.chapter;
    const mkCurtain = (side: -1 | 1) => {
      const c = this.add.container(side < 0 ? -W / 2 : W * 1.5, H / 2).setDepth(1300);
      const gr = this.add.graphics();
      gr.fillGradientStyle(0x9b2242, 0x7a1f3d, 0x5a0f2a, 0x4a0f26, 1).fillRect(
        -W / 2,
        -H / 2,
        W,
        H,
      );
      for (let i = 0; i < 6; i++) {
        gr.fillStyle(0x000000, 0.12).fillRect(-W / 2 + i * (W / 6) + 30, -H / 2, 26, H);
      }
      gr.fillStyle(GOLD_N, 1).fillRect(side < 0 ? W / 2 - 12 : -W / 2, -H / 2, 12, H);
      c.add(gr);
      return c;
    };
    const l = mkCurtain(-1);
    const r = mkCurtain(1);
    Sfx.play('swap', { volume: 0.6, rate: 0.7 });
    await new Promise<void>((res) => {
      this.tweens.add({ targets: l, x: W * 0.25, duration: 700, ease: 'Cubic.InOut' });
      this.tweens.add({
        targets: r,
        x: W * 0.75,
        duration: 700,
        ease: 'Cubic.InOut',
        onComplete: () => res(),
      });
    });
    const card = this.add.container(W / 2, H / 2).setDepth(1301);
    const board = this.add.image(0, 0, ATLAS, 'title_board').setScale(1.1);
    const big = label(this, 0, 10, `${t('shaadi.chapterN', { n: next })} · ${chapterName(next)}`, {
      size: 44,
      color: '#FFF4DC',
      strokeThickness: 8,
      maxWidth: 440,
    });
    card.add([board, big]);
    if (newSeason)
      card.add(
        label(this, 0, -120, t('shaadi.seasonStart', { n: newSeason }), {
          size: 40,
          color: '#FFE27A',
          maxWidth: W - 80,
        }),
      );
    card.add(label(this, 0, 110, placeName(next), { size: 30, color: '#FFE27A' }));
    card.setScale(0);
    this.tweens.add({ targets: card, scale: 1, duration: 420, ease: 'Back.Out' });
    // 加载下一章（懒加载）
    await new Promise<void>((res) => loadChapter(this, next, () => res()));
    await this.wait(1200);
    this.chapter = next;
    this.amb?.destroy();
    this.buildWorld();
    this.makeTitle();
    this.makeCard();
    this.hud.sync(false);
    // 幕布还合着，上一章的画面已经拆掉：这时释放它的图
    releaseChapters(this, next);
    this.tweens.add({
      targets: card,
      scale: 0,
      alpha: 0,
      duration: 260,
      ease: 'Cubic.In',
      onComplete: () => card.destroy(),
    });
    await new Promise<void>((res) => {
      this.tweens.add({ targets: l, x: -W / 2, duration: 700, ease: 'Cubic.InOut', delay: 200 });
      this.tweens.add({
        targets: r,
        x: W * 1.5,
        duration: 700,
        ease: 'Cubic.InOut',
        delay: 200,
        onComplete: () => {
          l.destroy();
          r.destroy();
          res();
        },
      });
    });
    this.setUiVisible(true);
    this.busy = false;
    await this.onEnter();
    this.refreshButtons();
  }

  // ───────── 弹窗 ─────────

  private openDaily() {
    if (this.busy) return;
    this.dailyPop = dailyPopup(this, (ev, from) => {
      this.dailyPop = null;
      flyEvents(this, this.hud, ev, from);
      this.refreshButtons();
    });
  }

  /** 对战入口：和好友（房间）或和 Chintu 练习 */
  private openBattle() {
    if (this.busy) return;
    const p = popup(this, 600, 560, t('shaadi.battle.title'));
    p.panel.add(this.add.image(-120, -140, ATLAS, 'p_priya').setScale(0.7));
    p.panel.add(this.add.image(120, -140, ATLAS, 'p_chintu').setScale(0.7));
    p.panel.add(label(this, 0, -140, 'VS', { size: 56, color: '#FFE27A', strokeThickness: 10 }));
    p.panel.add(ink(this, 0, -20, t('shaadi.battle.body'), 26, INK, 520));
    p.panel.add(
      makeButton(
        this,
        0,
        90,
        `⚔ ${t('shaadi.battle.friends')}`,
        () => p.close(() => openFriendsBattle(this)),
        {
          width: 440,
          height: 96,
        },
      ),
    );
    p.panel.add(
      makeButton(
        this,
        0,
        200,
        t('shaadi.battle.practice'),
        () => p.close(() => goto(this, 'Duel', {})),
        {
          width: 440,
          height: 88,
          style: 'secondary',
          fontSize: 30,
        },
      ),
    );
  }

  private openQuests() {
    if (this.busy) return;
    questsPopup(this, (ev, from) => {
      flyEvents(this, this.hud, ev, from);
      this.refreshButtons();
      this.time.delayedCall(900, () => this.openQuests());
    });
  }

  private tick() {
    const g = game();
    const now = Date.now();
    if (g.tick(now).length) markDirty();
    if (g.syncDay(today())) {
      markDirty();
      this.refreshButtons();
    }
    this.hud.tick(now);
  }
}

export { CHAPTER_COUNT, sunLeft };
