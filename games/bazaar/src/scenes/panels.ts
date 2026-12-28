/**
 * 弹窗：特殊牌教学卡、礼物卡、复活面板、结算面板。
 * 用 kit 的面板和按钮，标题统一挂一块集市布幅（sign），和对局的关卡挂牌一个风格。
 */
import Phaser from 'phaser';
import { Sfx } from '../../../_kit/src/audio';
import { INK, goto } from '../../../_kit/src/fx';
import { bigWin, punch } from '../../../_kit/src/fx2';
import { num, t } from '../../../_kit/src/i18n';
import { SunSDK, sdkReady, spend, spendError, canSkip } from '../../../_kit/src/sdk';
import { loadProgress, recordStage, storeProgress } from '../../../_kit/src/stageui';
import { MAX_STAGE } from '../logic/stage';
import { fmtBig } from '../../../_kit/src/td';
import {
  dim,
  cornerButton,
  label,
  makeButton,
  makePanel,
  popIn,
  spendButton,
  toast,
} from '../../../_kit/src/ui';
import { ATLAS, FOES_ATLAS, TileView, sfx } from './view';
import type { BossId, FoeKind } from '../logic/geo';
import { CH2_BOSSES } from '../logic/foes';
import { grantStarGifts, type PaidTool, type Stockable } from './items';

export const PANEL_DEPTH = 1200;

/** 面板 + 顶上一块布幅标题。返回容器（已经 popIn）。 */
function card(scene: Phaser.Scene, w: number, h: number, title: string, y = 0) {
  const { width: W, height: H } = scene.scale;
  const c = scene.add.container(W / 2, H / 2 + y).setDepth(PANEL_DEPTH + 1);
  c.add(makePanel(scene, w, h));
  const sign = scene.add
    .image(0, -h / 2 - 6, ATLAS, 'sign')
    .setScale(Math.min(0.9, (w + 40) / 440));
  c.add(sign);
  c.add(
    label(scene, 0, -h / 2 + 2, title, {
      size: 40,
      color: '#FFF4DC',
      maxWidth: sign.displayWidth - 90,
    }),
  );
  popIn(scene, c);
  return c;
}

function shade(scene: Phaser.Scene, a = 0.55) {
  return dim(scene, a).setDepth(PANEL_DEPTH);
}

export type TeachKind =
  | 'hidden'
  | 'gold'
  | 'tokri'
  | 'ice'
  | 'lock'
  | FoeKind
  | 'nakli'
  | 'chain'
  | 'fuse'
  | 'boss'
  | 'loot';

/** 小怪 / 陷阱 / Boss / 掉落的教学示意图：两块牌上摆着它，轻轻动。 */
function foeDemo(
  scene: Phaser.Scene,
  demo: Phaser.GameObjects.Container,
  kind: TeachKind,
  sample: string,
  still: (k: string | null) => TileView,
) {
  const art = scene.textures.exists(FOES_ATLAS);
  const img = (frame: string, x: number, y: number, s = 1) => {
    const o = scene.add.image(x, y, art ? FOES_ATLAS : ATLAS, art ? frame : 'fx_star').setScale(s);
    scene.children.remove(o);
    demo.add(o);
    return o;
  };
  const a = still(sample).setPosition(-66, 24);
  const b = still(sample).setPosition(66, 24);
  if (kind === 'loot') {
    const x = [-90, 0, 90];
    ['b_lantern', 'b_cage'].forEach((f, i) => img(f, x[i * 2]!, 10, 0.95));
    const star = scene.add.image(0, 10, ATLAS, 'star').setScale(0.7);
    scene.children.remove(star);
    demo.add(star);
    if (art) {
      const glow = scene.add
        .image(0, 10, FOES_ATLAS, 'loot_glow')
        .setScale(1.2)
        .setBlendMode(Phaser.BlendModes.ADD);
      scene.children.remove(glow);
      demo.addAt(glow, 0);
      scene.tweens.add({ targets: glow, angle: 360, duration: 6000, repeat: -1 });
    }
    return;
  }
  if (kind === 'boss') {
    img('timer_badge', -110, 0, 1.3);
    const n = label(scene, -110, -2, '4', { size: 38, color: '#FFF4DC' });
    scene.children.remove(n);
    demo.add(n);
    const hp = img('hp_frame', 40, 20, 0.62);
    const g = scene.add.graphics();
    scene.children.remove(g);
    g.fillStyle(0xe0222e, 1).fillRoundedRect(40 - 110, 12, 150, 16, 8);
    demo.add(g);
    void hp;
    return;
  }
  demo.add([a, b]);
  if (kind === 'chain') {
    for (let i = 0; i < 4; i++)
      img(i === 0 || i === 3 ? 'chain_pin' : 'chain_link', -48 + i * 32, 24, 1.3);
  } else if (kind === 'nakli') {
    b.setFake(true);
    b.setPosition(0, 6).setScale(1.2);
    a.setVisible(false);
  } else if (kind === 'fuse') {
    b.setPosition(0, 6).setScale(1.2).setFuse(4, true);
    a.setVisible(false);
  } else {
    const look: Record<FoeKind, [number, number, number]> = {
      bandar: [66, -10, 0.85],
      kauwa: [0, -60, 0.9],
      chuha: [0, 10, 0.95],
      bakri: [0, 0, 0.85],
    };
    const [x, y, s] = look[kind as FoeKind];
    const foe = img(`${kind}_0`, x, y, s).setOrigin(0.5, 0.75);
    if (kind === 'chuha') {
      a.setVisible(false);
      b.setVisible(false);
      const slot = scene.add.image(0, 34, ATLAS, 'tray_slot').setScale(1.3);
      scene.children.remove(slot);
      demo.addAt(slot, 0);
    }
    if (kind === 'kauwa') a.setLeaf('leaf');
    let f = 0;
    const flip = scene.time.addEvent({
      delay: 700,
      loop: true,
      callback: () => {
        if (!foe.active) return flip.remove();
        if (art) foe.setFrame(`${kind}_${++f % 2}`);
      },
    });
    demo.once(Phaser.GameObjects.Events.DESTROY, () => flip.remove());
  }
}

/** Boss 开场：大图从右边滑进来，名字挂牌 + 一句狠话，点一下继续。 */
export function showBossIntro(
  scene: Phaser.Scene,
  o: { id: BossId; tier: 'mini' | 'big' | 'final'; done: () => void },
) {
  const { width: W, height: H } = scene.scale;
  const sh = shade(scene, 0.68);
  const c = scene.add.container(0, 0).setDepth(PANEL_DEPTH + 1);
  const ch2 = CH2_BOSSES.has(o.id);
  const atlas = ch2 && scene.textures.exists('mela') ? 'mela' : FOES_ATLAS;
  const frame = scene.textures.exists(atlas)
    ? ch2 && atlas === FOES_ATLAS
      ? 'boss_thug_1'
      : `boss_${o.id}_1`
    : null;
  // 放射光
  const rays = scene.add.graphics({ x: W / 2, y: H * 0.42 });
  const tint = o.tier === 'final' ? 0xc39bff : o.tier === 'big' ? 0xff7a3a : 0xffc93c;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    rays
      .fillStyle(tint, 0.18)
      .fillTriangle(
        0,
        0,
        Math.cos(a - 0.1) * 700,
        Math.sin(a - 0.1) * 700,
        Math.cos(a + 0.1) * 700,
        Math.sin(a + 0.1) * 700,
      );
  }
  scene.tweens.add({ targets: rays, angle: 360, duration: 24000, repeat: -1 });
  c.add(rays);
  const size = o.tier === 'mini' ? 1.35 : 1.6;
  if (frame) {
    const boss = scene.add
      .image(W + 260, H * 0.42 + 40, atlas, frame)
      .setOrigin(0.5, 0.6)
      .setScale(size);
    c.add(boss);
    scene.tweens.add({ targets: boss, x: W / 2, duration: 420, ease: 'Back.Out' });
    scene.tweens.add({
      targets: boss,
      scaleY: size * 1.03,
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
      delay: 500,
    });
  }
  const tier = label(scene, W / 2, H * 0.42 - 270, t(`bazaar.boss.${o.tier}`), {
    size: o.tier === 'final' ? 72 : 56,
    color: o.tier === 'final' ? '#E8C8FF' : '#FFE14D',
    strokeThickness: 12,
  }).setScale(0);
  scene.tweens.add({ targets: tier, scale: 1, duration: 300, ease: 'Back.Out', delay: 260 });
  const sign = scene.add.image(W / 2, H * 0.42 + 250, ATLAS, 'sign').setScale(1.15);
  const name = label(scene, W / 2, sign.y + 6, t(`bazaar.boss.${o.id}.name`), {
    size: 44,
    color: '#FFF4DC',
    maxWidth: 420,
  });
  const line = label(scene, W / 2, sign.y + 96, `“${t(`bazaar.boss.${o.id}.line`)}”`, {
    size: 32,
    color: '#FFF4DC',
    wrap: W - 120,
  }).setOrigin(0.5, 0);
  c.add([tier, sign, name, line]);
  sfx('lose', { semi: -7, volume: 0.6 });
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    scene.tweens.add({
      targets: c,
      alpha: 0,
      duration: 200,
      onComplete: () => {
        c.destroy();
        sh.destroy();
        o.done();
      },
    });
  };
  scene.time.delayedCall(500, () => sh.once(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, close));
  scene.time.delayedCall(3200, close);
}

/** 第一次遇到特殊牌：一张小卡片，图 + 一句话。 */
export function showTeach(scene: Phaser.Scene, kind: TeachKind, sample: string, done: () => void) {
  const sh = shade(scene, 0.5);
  // 字多的语言把卡片撑高
  const text = label(scene, 0, 0, t(`bazaar.teach.${kind}`), {
    size: 30,
    color: INK,
    stroke: false,
    wrap: 480,
  }).setOrigin(0.5, 0);
  const h = Math.max(520, 400 + text.height);
  const c = card(scene, 560, h, t('bazaar.teach.title'), -20);
  // 示意图：一块会动的牌
  const demo = scene.add.container(0, -h / 2 + 200);
  c.add(demo);
  // 示意图的循环动画：关面板时要一起停掉，不然定时器会去动已经销毁的牌，整个游戏卡死
  const loops: Phaser.Time.TimerEvent[] = [];
  let flip: Phaser.Tweens.Tween | null = null;
  const still = (k: string | null) => {
    const v = new TileView(scene, -1).setFace(k);
    v.shadow.setAlpha(0.6);
    scene.children.remove(v);
    return v;
  };
  if (kind === 'tokri') {
    demo.add(scene.add.image(0, 10, ATLAS, 'tokri_back').setScale(1.1));
    for (let j = 0; j < 3; j++) {
      const v = still(j === 2 ? sample : null).setScale(0.77);
      v.setPosition(0, 10 + (82 - 75 - 8 * j) * 1.1);
      demo.add(v);
    }
    demo.add(scene.add.image(0, 10, ATLAS, 'tokri').setScale(1.1));
    demo.add(scene.add.image(55, 25, ATLAS, 'tokri_badge').setScale(0.9));
    demo.add(label(scene, 55, 23, '3', { size: 28, color: '#FFF4DC' }));
  } else if (!['hidden', 'gold', 'ice', 'lock'].includes(kind)) {
    foeDemo(scene, demo, kind, sample, still);
  } else {
    const v = still(kind === 'hidden' ? null : sample).setScale(1.25);
    demo.add(v);
    if (kind === 'gold') v.setGold(true);
    if (kind === 'ice') {
      v.setIce('ice');
      loops.push(
        scene.time.addEvent({
          delay: 1100,
          loop: true,
          callback: () => {
            const crack = v.iced?.frame.name === 'ice';
            v.setIce(crack ? 'crack' : 'ice');
            punch(v, 0.08, 180);
          },
        }),
      );
    }
    if (kind === 'lock') {
      v.setLock(2);
      let n = 2;
      loops.push(
        scene.time.addEvent({
          delay: 1000,
          loop: true,
          callback: () => {
            n = n <= 1 ? 3 : n - 1;
            v.setLock(n);
            if (v.lock) punch(v.lock.img, 0.25, 220);
          },
        }),
      );
    }
    if (kind === 'hidden') {
      loops.push(
        scene.time.addEvent({
          delay: 1300,
          loop: true,
          callback: () => {
            flip = scene.tweens.add({
              targets: v,
              scaleX: 0,
              duration: 140,
              yoyo: true,
              ease: 'Sine.InOut',
              onYoyo: () => v.setFace(v.faceUp ? null : sample),
            });
          },
        }),
      );
    }
  }
  c.add(text.setY(-h / 2 + 300));
  const close = () => {
    for (const ev of loops) ev.remove();
    flip?.stop();
    scene.tweens.killTweensOf(demo.list);
    sh.destroy();
    c.destroy();
    done();
  };
  c.add(makeButton(scene, 0, h / 2 - 58, t('bazaar.gotIt'), close, { width: 300, height: 92 }));
  sfx('reveal', { volume: 0.6 });
}

const TOOL_FRAME: Record<Stockable, string> = {
  magnet: 'b_magnet',
  shuffle: 'b_shuffle',
  out: 'b_out',
  revive: 'b_revive',
};

/** 礼物卡：一排道具图标 + 说明。 */
export function showGift(
  scene: Phaser.Scene,
  title: string,
  body: string,
  tools: Stockable[],
  done: () => void,
) {
  const sh = shade(scene, 0.5);
  const c = card(scene, 580, 470, title, -30);
  const n = tools.length;
  tools.forEach((k, i) => {
    const x = (i - (n - 1) / 2) * 124;
    const icon = scene.add.image(x, -60, ATLAS, TOOL_FRAME[k]).setScale(0);
    c.add(icon);
    scene.tweens.add({
      targets: icon,
      scale: 0.92,
      delay: 250 + i * 140,
      duration: 320,
      ease: 'Back.Out',
      onStart: () => sfx('coin', { semi: i * 2, volume: 0.6 }),
    });
    const badge = scene.add.image(x + 38, -22, ATLAS, 'b_lock_badge').setScale(0.9);
    c.add([badge, label(scene, x + 38, -24, '+1', { size: 22, color: '#5B2A0E', stroke: false })]);
  });
  c.add(label(scene, 0, 60, body, { size: 28, color: '#5a6690', stroke: false, wrap: 500 }));
  const close = () => {
    sh.destroy();
    c.destroy();
    done();
  };
  c.add(makeButton(scene, 0, 170, t('bazaar.gotIt'), close, { width: 300, height: 92 }));
}

export interface ReviveOpts {
  title: string;
  body: string;
  /** 本局第几次复活（服务端按次数计价） */
  level: number;
  free: boolean;
  onRevive: () => void;
  onGiveUp: () => void;
}

/** 复活面板：有免费的先用免费的，否则花 Sun。 */
export function showRevive(scene: Phaser.Scene, o: ReviveOpts) {
  const sh = shade(scene);
  const c = card(scene, 600, 560, o.title);
  const cart = scene.add.image(0, -120, ATLAS, 'thela').setScale(0.62);
  c.add(cart);
  scene.tweens.add({
    targets: cart,
    x: { from: -20, to: 20 },
    duration: 1400,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.InOut',
  });
  c.add(label(scene, 0, -6, o.body, { size: 28, color: '#5a6690', stroke: false, wrap: 520 }));
  const close = () => {
    sh.destroy();
    c.destroy();
  };
  let busy = false;
  const btn = o.free
    ? makeButton(
        scene,
        0,
        105,
        t('bazaar.freeRevive'),
        () => {
          close();
          o.onRevive();
        },
        { width: 480, height: 110, icon: 'revive' },
      )
    : spendButton(
        scene,
        0,
        105,
        'revive',
        o.level,
        () => {
          if (busy) return;
          busy = true;
          void spend('revive', o.level).then((r) => {
            busy = false;
            if (r === 'ok') {
              close();
              Sfx.play('sun_spend');
              o.onRevive();
            } else if (r === 'error') toast(scene, spendError());
          });
        },
        { width: 480, height: 110 },
      );
  c.add(btn);
  scene.tweens.add({
    targets: btn,
    scale: 1.04,
    duration: 500,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.InOut',
  });
  c.add(
    makeButton(
      scene,
      0,
      225,
      t('common.give_up'),
      () => {
        close();
        o.onGiveUp();
      },
      { width: 360, height: 88, style: 'plain' },
    ),
  );
}

export interface EndOpts {
  stage: number;
  endless: boolean;
  won: boolean;
  stars: number;
  score: number;
  coins: number;
  /** 无尽：撑到第几波 */
  wave?: number;
  reason?: string;
  /** 结算后补发的星星奖励 */
  onGifts?: (got: PaidTool[], total: number) => void;
}

/** 结算：记星星和最高分、上报进度、给出下一步。胜利时星星用 bigWin 砸进面板。 */
export function showEnd(scene: Phaser.Scene, o: EndOpts) {
  const { width: W, height: H } = scene.scale;
  const gameId = 'bazaar';
  const save = loadProgress(gameId, MAX_STAGE);
  let newBest = false;
  if (o.endless) {
    newBest = o.score > save.best;
    save.best = Math.max(save.best, o.score);
  } else if (o.won) recordStage(save, o.stage, o.stars);
  storeProgress(gameId, save);
  const level = o.endless ? Math.max(1, save.cleared) : o.stage;
  SunSDK.reportProgress({ level, score: o.score, cleared: save.cleared });
  SunSDK.gameOver({ level, score: o.score, cleared: save.cleared });
  const total = save.stars.reduce((s: number, v) => s + (v ?? 0), 0);

  shade(scene, 0.55);
  const canBuySkip = !o.won && !o.endless && sdkReady();
  const ph = canBuySkip ? 700 : 640;
  const title = o.endless
    ? t('bazaar.rushOver')
    : !o.won
      ? t('td.failed')
      : o.stage >= MAX_STAGE
        ? t('bazaar.allClear')
        : t('td.stageClear');
  const c = card(scene, 600, ph, title, 30);
  // 胜利时这一行会被 bigWin 的光芒盖住，只在没赢时显示
  if (!o.won)
    c.add(
      label(
        scene,
        0,
        -ph / 2 + 70,
        o.endless ? t('bazaar.rush') : t('td.stage', { n: num(o.stage) }),
        { size: 30, color: '#5a6690', stroke: false },
      ),
    );
  // 星星的位置（bigWin 叠在面板上方，砸到这里）
  const starY = H / 2 + 30 - ph / 2 + 165;
  if (o.won) {
    scene.time.delayedCall(260, () =>
      bigWin(scene, {
        stars: o.stars,
        x: W / 2,
        y: starY,
        size: 100,
        depth: PANEL_DEPTH + 5,
        onStar: (i) => sfx('star', { semi: i * 3 }),
      }),
    );
    sfx('win');
  } else if (newBest) {
    c.add(
      label(scene, 0, -ph / 2 + 160, t('common.new_best'), {
        size: 44,
        color: '#5BBA47',
        stroke: false,
      }),
    );
    sfx('win');
  } else {
    if (o.reason)
      c.add(
        label(scene, 0, -ph / 2 + 160, o.reason, {
          size: 32,
          color: '#E84A7F',
          stroke: false,
          wrap: 520,
        }),
      );
    Sfx.play('lose', { volume: 0.5 });
  }
  // 分数 + 金币
  const scoreTx = label(scene, 0, -20, `${t('common.score')}: 0`, {
    size: 44,
    color: '#F2542D',
    stroke: false,
  });
  c.add(scoreTx);
  scene.tweens.addCounter({
    from: 0,
    to: o.score,
    delay: 300,
    duration: 700,
    ease: 'Cubic.Out',
    onUpdate: (tw) =>
      scoreTx.setText(`${t('common.score')}: ${fmtBig(Math.round(tw.getValue() ?? 0))}`),
  });
  const sub = o.endless
    ? `${t('bazaar.waveN', { n: num(o.wave ?? 0) })} · ${t('common.best')}: ${fmtBig(save.best)}`
    : o.won && o.stars < 3
      ? t('bazaar.starTip')
      : '';
  if (sub)
    c.add(label(scene, 0, 36, sub, { size: 26, color: '#5a6690', stroke: false, wrap: 520 }));
  if (o.coins > 0) {
    c.add(scene.add.image(-40, 84, ATLAS, 'coin').setScale(0.6));
    c.add(
      label(scene, 4, 84, `×${num(o.coins)}`, {
        size: 32,
        color: '#C27A12',
        stroke: false,
      }).setOrigin(0, 0.5),
    );
  }

  const next = Math.min(MAX_STAGE, o.stage + 1);
  const by = ph / 2 - (canBuySkip ? 200 : 150);
  if (o.won && !o.endless && o.stage < MAX_STAGE) {
    c.add(
      makeButton(scene, 0, by, t('common.next_level'), () => goto(scene, 'Game', { stage: next }), {
        width: 440,
        height: 104,
        icon: 'btn_play',
      }),
    );
  } else if (o.won && !o.endless) {
    // 打完最终 Boss：下一步是无尽
    c.add(
      makeButton(
        scene,
        0,
        by,
        t('bazaar.rush'),
        () => goto(scene, 'Game', { endless: true, fresh: true }),
        { width: 440, height: 104, icon: 'btn_play' },
      ),
    );
  } else {
    c.add(
      makeButton(
        scene,
        0,
        by,
        t('common.retry'),
        () =>
          goto(
            scene,
            'Game',
            o.endless ? { endless: true, fresh: true } : { stage: o.stage, fresh: true },
          ),
        { width: 440, height: 104, icon: 'btn_retry' },
      ),
    );
  }
  c.add(cornerButton(scene, 'left', 600, -ph / 2, 'btn_home', () => goto(scene, 'Menu')));
  if (canBuySkip) {
    c.add(
      spendButton(
        scene,
        0,
        by + 112,
        'skip_level',
        o.stage,
        () => {
          if (!canSkip(o.stage, (n) => save.stars[n - 1])) {
            toast(scene, t('spend.skipNeedStar'));
            return;
          }
          void spend('skip_level', o.stage).then((r) => {
            if (r === 'ok') {
              Sfx.play('sun_spend');
              const s = loadProgress(gameId, MAX_STAGE);
              recordStage(s, o.stage, 0); // 跳过的关没有星，下一关就不能再跳
              storeProgress(gameId, s);
              // 最后一关跳过后没有下一关，回选关页
              if (o.stage >= MAX_STAGE) goto(scene, 'Menu');
              else goto(scene, 'Game', { stage: next });
            } else if (r === 'error') toast(scene, spendError());
          });
        },
        { width: 440, height: 92, fontSize: 30, style: 'secondary' },
      ),
    );
  }
  if (o.won && !o.endless && o.onGifts) {
    const got = grantStarGifts(total);
    if (got.length) scene.time.delayedCall(1600, () => o.onGifts!(got, total));
  }
}
