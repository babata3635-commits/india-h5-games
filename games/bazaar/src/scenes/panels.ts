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
import { STAGE_MAX, loadProgress, recordStage, storeProgress } from '../../../_kit/src/stageui';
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
import { ATLAS, TileView, sfx } from './view';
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

export type TeachKind = 'hidden' | 'gold' | 'tokri' | 'ice' | 'lock';

/** 第一次遇到特殊牌：一张小卡片，图 + 一句话。 */
export function showTeach(scene: Phaser.Scene, kind: TeachKind, sample: string, done: () => void) {
  const sh = shade(scene, 0.5);
  const c = card(scene, 560, 520, t('bazaar.teach.title'), -20);
  // 示意图：一块会动的牌
  const demo = scene.add.container(0, -40);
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
  c.add(
    label(scene, 0, 120, t(`bazaar.teach.${kind}`), {
      size: 30,
      color: INK,
      stroke: false,
      wrap: 480,
    }),
  );
  const close = () => {
    for (const ev of loops) ev.remove();
    flip?.stop();
    scene.tweens.killTweensOf(demo.list);
    sh.destroy();
    c.destroy();
    done();
  };
  c.add(makeButton(scene, 0, 205, t('bazaar.gotIt'), close, { width: 300, height: 92 }));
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
  const save = loadProgress(gameId);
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
  const title = o.endless ? t('bazaar.rushOver') : o.won ? t('td.stageClear') : t('td.failed');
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

  const next = Math.min(STAGE_MAX, o.stage + 1);
  const by = ph / 2 - (canBuySkip ? 200 : 150);
  if (o.won && !o.endless && o.stage < STAGE_MAX) {
    c.add(
      makeButton(scene, 0, by, t('common.next_level'), () => goto(scene, 'Game', { stage: next }), {
        width: 440,
        height: 104,
        icon: 'btn_play',
      }),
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
              const s = loadProgress(gameId);
              recordStage(s, o.stage, 0); // 跳过的关没有星，下一关就不能再跳
              storeProgress(gameId, s);
              goto(scene, 'Game', { stage: next });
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
