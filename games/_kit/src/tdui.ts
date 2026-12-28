import Phaser from 'phaser';
import { Sfx } from './audio';
import { burst, confetti, fadeIn, floatText, goto, INK } from './fx';
import { num, t } from './i18n';
import { SunSDK, canGet, canSkip, sdkReady, spend, spendError } from './sdk';
import { loadJSON, saveJSON } from './storage';
import { roomFromUrl } from './party';
import { PREFETCH_FROM, type Chapter2 } from './tdstage';
import { autoJoin, openFriendsBattle } from './partyui';
import {
  CH2_FROM,
  MAX_STAGE,
  UP_MAX,
  buyUpgrade,
  fmtBig,
  newSave,
  settleStage,
  upCost,
  upMult,
  type TdSave,
} from './td';
import {
  dim,
  iconButton,
  label,
  makeButton,
  makePanel,
  popIn,
  audioButtons,
  spendButton,
  starRow,
  cornerButton,
  moreGamesPill,
  toast,
} from './ui';

/**
 * 两款合成塔防共用的界面：存档、主页（选关/工坊/无尽）、工坊、结算/复活面板、波次横幅。
 * 每款游戏只需要提供图集、单位的名字和图标，以及自己的战斗场景。
 */

export interface TdGameDef {
  gameId: string;
  /** 图集 key。 */
  atlas: string;
  bg: string;
  /** 标题两行，第二行用金色。 */
  title: [string, string];
  /** i18n 前缀（qila / bagh）。 */
  ns: string;
  units: readonly string[];
  unlock: Record<string, number>;
  maxLevel: number;
  /** 单位在某个等级的图集帧。 */
  frame: (unit: string, level: number) => string;
  endlessFrom: number;
  /** 主页背景上的装饰（可选）。 */
  decorate?: (scene: Phaser.Scene) => void;
  /** 有好友对战（限时无尽比分）：主页加按钮、邀请链接直接进房间。main.ts 里要 registerParty。 */
  party?: boolean;
  /** 第二章素材（打过第 50 关后主页也换第二章的背景）。 */
  chapter2?: Chapter2;
}

const saveKey = (id: string) => `${id}:save`;

export function loadSave(id: string): TdSave {
  const s = loadJSON<Partial<TdSave>>(saveKey(id), {});
  const base = newSave();
  return {
    gold: Number.isFinite(s.gold) ? Math.max(0, s.gold!) : 0,
    levels: base.levels.map((_, i) => Math.max(0, Math.min(UP_MAX, s.levels?.[i] ?? 0))),
    cleared: Math.max(0, Math.min(MAX_STAGE, s.cleared ?? 0)),
    stars: Array.isArray(s.stars) ? s.stars.slice(0, MAX_STAGE) : [],
    bestWave: s.bestWave ?? 0,
  };
}

export function storeSave(id: string, s: TdSave) {
  saveJSON(saveKey(id), s);
}

/** 背景：等比铺满（不拉伸），顶部对齐。 */
export function addBackground(scene: Phaser.Scene, key: string) {
  const { width: W, height: H } = scene.scale;
  const bg = scene.add.image(W / 2, 0, key).setOrigin(0.5, 0);
  bg.setScale(Math.max(W / bg.width, H / bg.height));
  return bg;
}

/** 金币胶囊（局外的工坊金币 / 局内的金币或水）。 */
export function coinPill(
  scene: Phaser.Scene,
  x: number,
  y: number,
  icon: [string, string],
  value: number,
) {
  const g = scene.add.graphics();
  g.fillStyle(0x1d2b53, 0.75).fillRoundedRect(0, -28, 210, 56, 28);
  const img = scene.add.image(30, 0, icon[0], icon[1]).setScale(48 / 44);
  const tx = label(scene, 64, 0, fmtBig(value), { size: 34, color: '#FFF4DC' }).setOrigin(0, 0.5);
  const c = scene.add.container(x, y, [g, img, tx]).setDepth(500);
  let shown = value;
  return Object.assign(c, {
    icon: img,
    set(v: number, animate = true) {
      if (Math.round(v) === Math.round(shown)) return;
      if (animate && v > shown)
        scene.tweens.add({ targets: img, scale: 1.4, duration: 90, yoyo: true });
      shown = v;
      tx.setText(fmtBig(v));
      tx.setScale(1);
      if (tx.width > 136) tx.setScale(136 / tx.width);
    },
  });
}

// ───────────────────────── 主页

export function makeMenuScene(def: TdGameDef) {
  return class TdMenu extends Phaser.Scene {
    private pick = 1;
    private stageText!: Phaser.GameObjects.Text;
    private starsBox?: Phaser.GameObjects.Container;

    constructor() {
      super('Menu');
    }

    create() {
      // 点邀请链接进来：直接进房间
      if (def.party && autoJoin(this, roomFromUrl())) return;
      const { width: W, height: H } = this.scale;
      fadeIn(this);
      const save = loadSave(def.gameId);
      const ch2 = def.chapter2;
      const late = save.cleared + 1 >= CH2_FROM && !!ch2?.ready(this.game);
      if (ch2 && save.cleared + 1 >= PREFETCH_FROM) ch2.load(this.game);
      addBackground(this, late ? ch2!.bg : def.bg);
      this.add.rectangle(0, 0, W, H, 0x101a36, 0.35).setOrigin(0);
      def.decorate?.(this);
      this.pick = Math.min(MAX_STAGE, save.cleared + 1);

      const title = this.add.container(W / 2, 210);
      title.add(
        label(this, 0, -54, def.title[0], { size: 108, color: '#FFFFFF', strokeThickness: 16 }),
      );
      title.add(
        label(this, 0, 52, def.title[1], { size: 108, color: '#FFC93C', strokeThickness: 16 }),
      );
      title.setScale(0).setAngle(-3);
      this.tweens.add({ targets: title, scale: 1, duration: 550, ease: 'Back.Out' });
      label(this, W / 2, 340, t(`games.${def.gameId}.short`), {
        size: 30,
        color: '#FFF4DC',
        maxWidth: W - 90,
      });

      // 一排合成链展示：同一个单位从 1 级到最高级
      const show = def.units[0]!;
      const n = def.maxLevel;
      const step = Math.min(96, (W - 80) / n);
      for (let l = 1; l <= n; l++) {
        const x = W / 2 + (l - (n + 1) / 2) * step;
        const img = this.add.image(x, 470, def.atlas, def.frame(show, l)).setScale(0);
        const k = (0.55 + 0.07 * l) * (step / 96);
        this.tweens.add({
          targets: img,
          scale: k,
          delay: 200 + l * 90,
          duration: 380,
          ease: 'Back.Out',
        });
        this.tweens.add({
          targets: img,
          y: 456,
          duration: 900 + l * 80,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.InOut',
          delay: l * 60,
        });
      }
      label(this, W / 2, 560, t('td.mergeHint'), { size: 26, color: '#FFC93C', maxWidth: W - 80 });

      // 选关
      const y0 = H - 520;
      const panel = this.add.container(W / 2, y0);
      panel.add(makePanel(this, 560, 230));
      this.stageText = label(this, 0, -50, '', { size: 54, color: INK, stroke: false });
      panel.add(this.stageText);
      const back = iconButton(this, -220, -40, 'btn_play', () => this.move(-1, save), 70);
      back.setFlipX(true);
      panel.add(back);
      panel.add(iconButton(this, 220, -40, 'btn_play', () => this.move(1, save), 70));
      panel.add(
        label(this, 0, 64, `${t('td.cleared')}: ${num(save.cleared)} / ${num(MAX_STAGE)}`, {
          size: 26,
          color: '#5a6690',
          stroke: false,
        }),
      );
      this.refresh(save);

      makeButton(
        this,
        def.party ? W / 2 - 110 : W / 2,
        H - 330,
        t('common.play'),
        () => goto(this, 'Game', { stage: this.pick }),
        {
          width: def.party ? 380 : 420,
          height: 118,
          icon: 'btn_play',
        },
      );
      if (def.party) {
        // 好友对战：同一张图、同一串无尽波次，限时比击杀
        makeButton(
          this,
          W / 2 + 205,
          H - 330,
          `⚔ ${t('party.battle')}`,
          () => openFriendsBattle(this),
          {
            width: 230,
            height: 118,
            fontSize: 26,
          },
        );
      }
      makeButton(this, W / 2 - 160, H - 190, t('td.workshop'), () => goto(this, 'Workshop'), {
        width: 300,
        height: 96,
        style: 'secondary',
      });
      const endless = makeButton(
        this,
        W / 2 + 160,
        H - 190,
        t('td.endless'),
        () => {
          if (save.cleared < def.endlessFrom)
            toast(this, t('td.endlessLocked', { n: def.endlessFrom }));
          else goto(this, 'Game', { endless: true });
        },
        { width: 300, height: 96, style: 'secondary' },
      );
      if (save.cleared < def.endlessFrom) endless.setAlpha(0.55);
      if (save.bestWave > 0)
        label(this, W / 2 + 160, H - 120, `${t('td.bestWave')}: ${num(save.bestWave)}`, {
          size: 24,
          color: '#FFC93C',
        });
      coinPill(this, 20, 62, [def.atlas, 'coin'], save.gold);
      moreGamesPill(this, W - 424, 62);
      audioButtons(this, W - 62, 62, 76);
    }

    private move(d: number, save: TdSave) {
      const max = Math.min(MAX_STAGE, save.cleared + 1);
      this.pick = Phaser.Math.Wrap(this.pick - 1 + d, 0, max) + 1;
      this.refresh(save);
    }

    private refresh(save: TdSave) {
      this.stageText.setText(t('td.stage', { n: num(this.pick) }));
      this.starsBox?.destroy();
      const st = save.stars[this.pick - 1] ?? 0;
      this.starsBox = starRow(this, this.scale.width / 2, this.scale.height - 520 + 14, st, 36);
      if (this.pick % 10 === 0) this.stageText.setText(`${t('td.stage', { n: num(this.pick) })} ★`);
    }
  };
}

// ───────────────────────── 工坊

export function makeWorkshopScene(def: TdGameDef) {
  return class TdWorkshop extends Phaser.Scene {
    constructor() {
      super('Workshop');
    }

    create() {
      const { width: W, height: H } = this.scale;
      fadeIn(this);
      addBackground(this, def.bg);
      this.add.rectangle(0, 0, W, H, 0x101a36, 0.55).setOrigin(0);
      const save = loadSave(def.gameId);
      const reach = save.cleared + 1;
      iconButton(this, 62, 62, 'btn_home', () => goto(this, 'Menu'), 76);
      label(this, W / 2, 62, t('td.workshop'), { size: 56, color: '#FFC93C' });
      const pill = coinPill(this, W - 240, 62, [def.atlas, 'coin'], save.gold);
      label(this, W / 2, 140, t('td.workshopHint'), { size: 26, color: '#FFF4DC', wrap: W - 80 });

      const rowH = Math.min(170, (H - 240) / def.units.length);
      def.units.forEach((u, i) => {
        const y = 210 + rowH * (i + 0.5);
        const c = this.add.container(W / 2, y);
        const g = this.add.graphics();
        g.fillStyle(0xfff4dc, 1).fillRoundedRect(-330, -rowH / 2 + 8, 660, rowH - 16, 24);
        g.lineStyle(4, 0x1d2b53, 1).strokeRoundedRect(-330, -rowH / 2 + 8, 660, rowH - 16, 24);
        c.add(g);
        const locked = def.unlock[u]! > reach;
        const lv = save.levels[i] ?? 0;
        const icon = this.add.image(
          -262,
          0,
          def.atlas,
          def.frame(u, Math.min(def.maxLevel, 1 + Math.floor(lv / 30))),
        );
        icon.setScale((rowH - 30) / icon.height);
        c.add(icon);
        c.add(
          label(this, -180, -26, t(`${def.ns}.unit.${u}`), {
            size: 36,
            color: INK,
            stroke: false,
          }).setOrigin(0, 0.5),
        );
        if (locked) {
          icon.setTint(0x333344).setAlpha(0.6);
          c.add(
            label(this, -180, 22, t('td.unlockAt', { n: def.unlock[u]! }), {
              size: 26,
              color: '#8a8fa8',
              stroke: false,
            }).setOrigin(0, 0.5),
          );
          this.add.existing(c);
          return;
        }
        const info = label(this, -180, 22, '', {
          size: 26,
          color: '#5a6690',
          stroke: false,
        }).setOrigin(0, 0.5);
        c.add(info);
        const btn = makeButton(
          this,
          200,
          0,
          '000000',
          () => {
            if (!buyUpgrade(save, i)) {
              toast(this, t('td.needGold'));
              return;
            }
            storeSave(def.gameId, save);
            Sfx.play('coin');
            burst(this, W / 2 - 262, y, 'fx-star', 12, { tint: [0xffc93c, 0xfff4dc] });
            this.tweens.add({ targets: icon, scale: icon.scale * 1.2, duration: 100, yoyo: true });
            pill.set(save.gold);
            refresh();
          },
          { width: 220, height: 84, fontSize: 30 },
        );
        c.add(btn);
        const refresh = () => {
          const l = save.levels[i] ?? 0;
          info.setText(`${t('td.lv', { n: l })}  ·  ${t('td.power')} ×${multText(l)}`);
          const maxed = l >= UP_MAX;
          btn.label.setText(maxed ? 'MAX' : `● ${fmtBig(upCost(l))}`);
          btn.label.setScale(1);
          if (btn.label.width > 180) btn.label.setScale(180 / btn.label.width);
          btn.setEnabled(!maxed && save.gold >= upCost(l));
        };
        refresh();
      });
    }
  };
}

const multText = (lv: number) => {
  const m = upMult(lv);
  return m < 10 ? m.toFixed(2) : m < 1000 ? m.toFixed(0) : fmtBig(m);
};

// ───────────────────────── 局内的通用件

/** “第 2/4 波”“Boss 来了！”横幅。 */
export function waveBanner(scene: Phaser.Scene, text: string, boss: boolean) {
  const { width: W, height: H } = scene.scale;
  const y = H * 0.36;
  const g = scene.add.graphics().setDepth(700);
  g.fillStyle(boss ? 0xc8102e : 0x1d2b53, 0.85).fillRect(-W, -46, W * 2, 92);
  const tx = label(scene, 0, 0, text, {
    size: boss ? 58 : 50,
    color: boss ? '#FFC93C' : '#FFFFFF',
  });
  const c = scene.add
    .container(W / 2, y, [g, tx])
    .setDepth(700)
    .setScale(1, 0);
  scene.tweens.add({ targets: c, scaleY: 1, duration: 220, ease: 'Back.Out' });
  scene.tweens.add({
    targets: c,
    alpha: 0,
    delay: boss ? 1500 : 1000,
    duration: 300,
    onComplete: () => c.destroy(),
  });
  if (boss) scene.cameras.main.shake(400, 0.006);
}

/** 合成时一圈光 + 星星 + 飘字，等级越高越隆重。 */
export function mergeFx(
  scene: Phaser.Scene,
  x: number,
  y: number,
  level: number,
  maxLevel: number,
  trait?: string,
) {
  const big = level >= maxLevel - 2;
  Sfx.play(big ? 'merge_big' : 'merge', { rate: 0.9 + level * 0.04 });
  const ring = scene.add
    .image(x, y, 'fx-ring')
    .setDepth(600)
    .setScale(0.3)
    .setTint(big ? 0xffc93c : 0xffffff);
  scene.tweens.add({
    targets: ring,
    scale: big ? 3 : 2,
    alpha: 0,
    duration: 450,
    onComplete: () => ring.destroy(),
  });
  burst(
    scene,
    x,
    y,
    'fx-star',
    big ? 24 : 12,
    { tint: [0xffc93c, 0xfff4dc, 0xff9f1c], speed: { min: 150, max: big ? 520 : 360 } },
    600,
  );
  floatText(scene, x, y - 50, `LV ${level}`, {
    size: big ? 54 : 42,
    color: big ? '#FFC93C' : '#FFFFFF',
    depth: 620,
  });
  if (trait)
    floatText(scene, x, y - 4, trait, { size: 28, color: '#7FD1F2', hold: 700, depth: 620 });
  if (big) {
    scene.cameras.main.flash(160, 255, 230, 150);
    if (level === maxLevel) confetti(scene, 50);
  }
}

export interface OutcomeOpts {
  def: TdGameDef;
  stage: number;
  endless: boolean;
  won: boolean;
  stars: number;
  progress: number;
  /** 无尽模式撑过的波数。 */
  waves: number;
  score: number;
  revives: number;
  canRevive: boolean;
  onRevive: () => void;
  onSkip?: () => void;
}

/** 失败时先问要不要复活（花 Sun），不复活再结算。 */
export function showRevive(scene: Phaser.Scene, o: OutcomeOpts) {
  if (!canGet('revive')) {
    showResult(scene, o);
    return;
  }
  const { width: W, height: H } = scene.scale;
  const shade = dim(scene, 0.55).setDepth(800);
  const panel = scene.add.container(W / 2, H / 2).setDepth(801);
  panel.add(makePanel(scene, 600, 560));
  panel.add(
    label(scene, 0, -200, t('td.breached'), { size: 54, color: INK, stroke: false, maxWidth: 520 }),
  );
  panel.add(
    label(scene, 0, -110, t('td.reviveBody'), {
      size: 28,
      color: '#5a6690',
      stroke: false,
      wrap: 500,
    }),
  );
  let busy = false;
  const level = o.revives + 1;
  const btn = spendButton(
    scene,
    0,
    20,
    'revive',
    level,
    () => {
      if (busy) return;
      busy = true;
      void spend('revive', level).then((r) => {
        busy = false;
        if (r === 'ok') {
          shade.destroy();
          panel.destroy();
          Sfx.play('sun_spend');
          o.onRevive();
        } else if (r === 'error') toast(scene, spendError('revive'));
      });
    },
    { width: 480, height: 110 },
  );
  panel.add(btn);
  scene.tweens.add({
    targets: btn,
    scale: 1.04,
    duration: 500,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.InOut',
  });
  panel.add(
    makeButton(
      scene,
      0,
      170,
      t('common.give_up'),
      () => {
        shade.destroy();
        panel.destroy();
        showResult(scene, o);
      },
      { width: 360, height: 88, style: 'plain' },
    ),
  );
  popIn(scene, panel);
}

/** 结算：发金币、记星星、报分数。 */
export function showResult(scene: Phaser.Scene, o: OutcomeOpts) {
  const { width: W, height: H } = scene.scale;
  const save = loadSave(o.def.gameId);
  let gold = 0;
  let newBest = false;
  if (o.endless) {
    newBest = o.waves > save.bestWave;
    save.bestWave = Math.max(save.bestWave, o.waves);
    // 无尽模式也给点金币：按撑过的波数折算成当前最高关的奖励
    gold = Math.round(
      settleStage({ ...save, cleared: MAX_STAGE }, Math.max(1, save.cleared), true, 0, 1) *
        0.15 *
        Math.min(10, o.waves / 2),
    );
    save.gold += gold;
  } else {
    gold = settleStage(save, o.stage, o.won, o.stars, o.progress);
  }
  storeSave(o.def.gameId, save);
  const level = o.endless ? Math.max(1, save.cleared) : o.stage;
  SunSDK.reportProgress({ level, score: o.score, cleared: save.cleared });
  SunSDK.gameOver({
    level,
    score: o.score,
    cleared: save.cleared,
    ...(o.endless ? {} : { won: o.won }),
  });
  if (o.won) {
    Sfx.play('win');
    confetti(scene, 90);
  } else Sfx.play('lose', { volume: 0.7 });

  dim(scene, 0.55).setDepth(800);
  const panel = scene.add.container(W / 2, H / 2).setDepth(801);
  const canBuySkip = !o.won && !o.endless && !!o.onSkip && sdkReady();
  const ph = canBuySkip ? 760 : 660;
  const top = -320;
  panel.setY(H / 2 - (ph - 640) / 2);
  panel.add(makePanel(scene, 600, ph).setY(top + ph / 2));
  // 第一次打过第 100 关：全部通关
  const allClear = o.won && !o.endless && o.stage === MAX_STAGE;
  const title = o.endless
    ? t('td.endlessOver')
    : allClear
      ? t('td.allClear')
      : o.won
        ? t('td.stageClear')
        : t('td.failed');
  panel.add(label(scene, 0, -250, title, { size: 54, color: INK, stroke: false, maxWidth: 520 }));
  panel.add(
    label(
      scene,
      0,
      -180,
      o.endless ? t('td.wavesSurvived', { n: o.waves }) : t('td.stage', { n: num(o.stage) }),
      {
        size: 32,
        color: '#5a6690',
        stroke: false,
      },
    ),
  );
  if (o.won) panel.add(starRow(scene, 0, -90, o.stars, 76, true));
  else if (o.endless && newBest)
    panel.add(
      label(scene, 0, -100, t('common.new_best'), { size: 40, color: '#5BBA47', stroke: false }),
    );
  const coin = scene.add.image(-60, 20, o.def.atlas, 'coin').setScale(1.3);
  const gt = label(scene, -24, 20, `+${fmtBig(gold)}`, {
    size: 52,
    color: '#F2542D',
    stroke: false,
  }).setOrigin(0, 0.5);
  panel.add([coin, gt]);
  panel.add(
    label(scene, 0, 80, t(allClear ? 'td.allClearBody' : 'td.goldHint'), {
      size: 24,
      color: '#5a6690',
      stroke: false,
      wrap: 520,
    }),
  );

  const next = Math.min(MAX_STAGE, o.stage + 1);
  if (o.won && !o.endless && o.stage < MAX_STAGE) {
    panel.add(
      makeButton(
        scene,
        0,
        170,
        t('common.next_level'),
        () => goto(scene, 'Game', { stage: next }),
        {
          width: 440,
          height: 104,
          icon: 'btn_play',
        },
      ),
    );
  } else {
    panel.add(
      makeButton(
        scene,
        0,
        170,
        t('common.retry'),
        () => goto(scene, 'Game', o.endless ? { endless: true } : { stage: o.stage }),
        {
          width: 440,
          height: 104,
          icon: 'btn_retry',
        },
      ),
    );
  }
  panel.add(cornerButton(scene, 'left', 600, top, 'btn_home', () => goto(scene, 'Menu')));
  panel.add(
    makeButton(scene, 0, 272, t('td.workshop'), () => goto(scene, 'Workshop'), {
      width: 300,
      height: 72,
      style: 'secondary',
      fontSize: 28,
    }),
  );
  if (canBuySkip) {
    const skip = spendButton(
      scene,
      0,
      376,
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
            const s = loadSave(o.def.gameId);
            settleStage(s, o.stage, true, 0, 1); // 跳过的关没有星，下一关就不能再跳
            storeSave(o.def.gameId, s);
            goto(scene, 'Game', { stage: next });
          } else if (r === 'error') toast(scene, spendError());
        });
      },
      { width: 440, height: 92, fontSize: 30, style: 'secondary' },
    );
    panel.add(skip);
  }
  popIn(scene, panel);
}

/** 加速按钮：×1 / ×2。 */
export function speedButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  onChange: (k: number) => void,
) {
  let k = loadJSON<number>('td:speed', 1) === 2 ? 2 : 1;
  const g = scene.add.graphics();
  const tx = label(scene, 0, 0, '', { size: 32, color: '#FFFFFF' });
  const c = scene.add.container(x, y, [g, tx]).setDepth(500).setSize(96, 64);
  const draw = () => {
    g.clear();
    g.fillStyle(k === 2 ? 0xff9f1c : 0x1d2b53, 0.9).fillRoundedRect(-48, -32, 96, 64, 22);
    g.lineStyle(4, 0x1d2b53, 1).strokeRoundedRect(-48, -32, 96, 64, 22);
    tx.setText(`▶×${k}`);
  };
  draw();
  onChange(k);
  c.setInteractive({ useHandCursor: true });
  c.on('pointerup', () => {
    k = k === 1 ? 2 : 1;
    saveJSON('td:speed', k);
    Sfx.play('ui_click');
    draw();
    onChange(k);
  });
  return c;
}

/** 合成后新形态的特点（“三连发”“穿透”“点燃”……）。 */
export function traitOf(
  prev: Record<string, unknown>,
  next: Record<string, unknown>,
): string | undefined {
  const n = (k: string, o: Record<string, unknown>) => Number(o[k] ?? 0);
  const b = (k: string, o: Record<string, unknown>) => Boolean(o[k]);
  if (n('shots', next) > n('shots', prev) && n('shots', next) < 20)
    return t('td.trait.shots', { n: n('shots', next) });
  if (n('shots', next) >= 20 && n('shots', prev) < 20) return t('td.trait.storm');
  if (n('pierce', next) && !n('pierce', prev)) return t('td.trait.pierce');
  if (n('burn', next) && !n('burn', prev)) return t('td.trait.burn');
  if (n('freezeEvery', next) && !n('freezeEvery', prev)) return t('td.trait.freeze');
  if (n('falloff', next) === 1 && n('falloff', prev) < 1) return t('td.trait.nofalloff');
  if (n('chain', next) > n('chain', prev)) return t('td.trait.chain', { n: n('chain', next) });
  if (n('spread', next) && !n('spread', prev)) return t('td.trait.spread');
  if (n('vuln', next) && !n('vuln', prev)) return t('td.trait.vuln');
  if (n('aura', next) > n('aura', prev)) return t('td.trait.aura');
  if (b('lane', next) && !b('lane', prev)) return t('td.trait.lane');
  if (n('side', next) && !n('side', prev)) return t('td.trait.side');
  if (n('stun', next) && !n('stun', prev)) return t('td.trait.stun');
  if (n('regen', next) && !n('regen', prev)) return t('td.trait.regen');
  if (n('boom', next) && !n('boom', prev)) return t('td.trait.boom');
  if (n('heal', next) && !n('heal', prev)) return t('td.trait.heal');
  if (n('rows', next) > n('rows', prev)) return t('td.trait.rows');
  if (n('thorns', next) && !n('thorns', prev)) return t('td.trait.thorns');
  return undefined;
}

export { fmtBig };
