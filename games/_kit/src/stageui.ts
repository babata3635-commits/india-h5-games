import Phaser from 'phaser';
import { Sfx } from './audio';
import { confetti, fadeIn, goto, INK } from './fx';
import { num, t } from './i18n';
import { LOGO, titleLogo } from './levelmap';
import { SunSDK, canGet, canSkip, sdkReady, spend, spendError, type SunItem } from './sdk';
import { roomFromUrl } from './party';
import { autoJoin, openFriendsBattle, registerParty } from './partyui';
import { loadJSON, saveJSON } from './storage';
import { fmtBig } from './td';
import { addBackground } from './tdui';
import {
  cornerButton,
  dim,
  iconButton,
  label,
  makeButton,
  makePanel,
  moreGamesPill,
  popIn,
  audioButtons,
  spendButton,
  starRow,
  toast,
} from './ui';

/**
 * 999 关闯关类小游戏（Laddu Jod、Kancha Blast）共用的界面：
 * 存档（已通关数、每关星数、无尽最高分）、主页（选关 + 无尽）、复活面板、结算面板。
 * 和塔防的 tdui 不同：没有金币和工坊，成长全在关卡本身。
 */

export const STAGE_MAX = 999;

export interface StageSave {
  cleared: number;
  stars: number[];
  best: number;
}

const key = (id: string) => `${id}:prog`;

/**
 * 读存档。max = 这款游戏一共几关（默认 999）：关卡数改少以后，老存档里超出的部分不算，
 * 打得比 max 还远的老玩家就是全部通关。
 */
export function loadProgress(id: string, max = STAGE_MAX): StageSave {
  const s = loadJSON<Partial<StageSave>>(key(id), {});
  return {
    cleared: Math.max(0, Math.min(max, Math.floor(s.cleared ?? 0))),
    stars: Array.isArray(s.stars) ? s.stars.slice(0, max) : [],
    best: Number.isFinite(s.best) ? Math.max(0, s.best!) : 0,
  };
}

export function storeProgress(id: string, s: StageSave) {
  saveJSON(key(id), s);
}

/** 记一关的结果，返回是否首次通过。 */
export function recordStage(s: StageSave, stage: number, stars: number) {
  const first = stage > s.cleared;
  s.cleared = Math.max(s.cleared, stage);
  s.stars[stage - 1] = Math.max(s.stars[stage - 1] ?? 0, stars);
  return first;
}

export interface StageGameDef {
  gameId: string;
  atlas: string;
  bg: string;
  /** 主页（选关页）单独用的背景；画得更满的那种，只盖一层很淡的底色。没有就用 bg。 */
  menuBg?: string;
  title: [string, string];
  endlessFrom: number;
  /** 主页标题下方的展示（合成链、弹珠……），y 是可用区域的中线。 */
  showcase: (scene: Phaser.Scene, y: number) => void;
  /** 主页底色上再盖一层的颜色。 */
  tint?: number;
  /** 一句话介绍放哪里：默认在标题下面；展示区很高、会压到字的游戏放屏幕最下面 */
  tagline?: 'top' | 'bottom';
  /** 能开好友比分房间（主页多一个 Friends Battle 按钮；场景表里要有 PartyScene、RaceScene） */
  party?: boolean;
  /** 用图集里的标志图代替两行文字标题（新一批精品游戏用；width 是显示宽度） */
  logo?: { atlas: string; frame: string; width: number };
  /** 一共几关（默认 STAGE_MAX = 999）。 */
  maxStage?: number;
  /** 点「开始」/「无尽」之前问一句：返回 false 就不开局（比如主页上选中的角色还没解锁，游戏自己弹解锁提示）。 */
  canPlay?: (scene: Phaser.Scene) => boolean;
}

export function makeStageMenu(def: StageGameDef) {
  return class StageMenu extends Phaser.Scene {
    private pick = 1;
    private stageText!: Phaser.GameObjects.Text;
    private starsBox?: Phaser.GameObjects.Container;
    private panelY = 0;

    constructor() {
      super('Menu');
    }

    create() {
      const { width: W, height: H } = this.scale;
      if (def.party) {
        registerParty({
          gameId: def.gameId,
          menu: 'Menu',
          play: 'Game',
          background: (s) => addBackground(s, def.bg),
        });
        // 点邀请链接进来：直接进房间
        if (autoJoin(this, roomFromUrl())) return;
      }
      fadeIn(this);
      addBackground(this, def.menuBg ?? def.bg);
      this.add.rectangle(0, 0, W, H, def.tint ?? 0x101a36, def.menuBg ? 0.1 : 0.4).setOrigin(0);
      const MAX = def.maxStage ?? STAGE_MAX;
      const save = loadProgress(def.gameId, MAX);
      this.pick = Math.min(MAX, save.cleared + 1);

      // 载了统一标题牌（BootScene 里的 LOGO）就用它，不再写一句话介绍；没换的游戏照旧
      if (this.textures.exists(LOGO)) titleLogo(this);
      else this.oldTitle(W, H);

      this.panelY = H - 500;
      def.showcase(this, (400 + this.panelY - 130) / 2);

      const panel = this.add.container(W / 2, this.panelY);
      panel.add(makePanel(this, 560, 230));
      this.stageText = label(this, 0, -50, '', { size: 54, color: INK, stroke: false });
      panel.add(this.stageText);
      const back = iconButton(this, -220, -40, 'btn_play', () => this.move(-1, save), 70);
      back.setFlipX(true);
      panel.add(back);
      panel.add(iconButton(this, 220, -40, 'btn_play', () => this.move(1, save), 70));
      panel.add(
        label(this, 0, 64, `${t('td.cleared')}: ${num(save.cleared)} / ${num(MAX)}`, {
          size: 26,
          color: '#5a6690',
          stroke: false,
        }),
      );
      this.refresh(save);

      makeButton(
        this,
        W / 2,
        H - 310,
        t('common.play'),
        () => {
          if (def.canPlay && !def.canPlay(this)) return;
          goto(this, 'Game', { stage: this.pick });
        },
        {
          width: 420,
          height: 118,
          icon: 'btn_play',
        },
      );
      const locked = save.cleared < def.endlessFrom;
      // 有好友对战时：无尽和好友对战并排
      const half = def.party ? 135 : 0;
      if (def.party)
        makeButton(
          this,
          W / 2 + half,
          H - 175,
          `⚔ ${t('party.battle')}`,
          () => openFriendsBattle(this),
          { width: 260, height: 96, fontSize: 28 },
        );
      const endless = makeButton(
        this,
        W / 2 - half,
        H - 175,
        t('td.endless'),
        () => {
          if (locked) toast(this, t('td.endlessLocked', { n: def.endlessFrom }));
          else if (!def.canPlay || def.canPlay(this)) goto(this, 'Game', { endless: true });
        },
        {
          width: def.party ? 260 : 360,
          height: 96,
          style: 'secondary',
          fontSize: def.party ? 28 : undefined,
        },
      );
      if (locked) endless.setAlpha(0.55);
      if (save.best > 0)
        label(this, W / 2, H - 100, `${t('common.best')}: ${fmtBig(save.best)}`, {
          size: 26,
          color: '#FFC93C',
        });
      moreGamesPill(this, 20, 62);
      audioButtons(this, W - 62, 62, 76);
    }

    private oldTitle(W: number, H: number) {
      const title = this.add.container(W / 2, 220);
      if (def.logo) {
        const img = this.add.image(0, -14, def.logo.atlas, def.logo.frame);
        img.setScale(def.logo.width / img.width);
        title.add(img);
      } else {
        title.add(
          label(this, 0, -54, def.title[0], { size: 108, color: '#FFFFFF', strokeThickness: 16 }),
        );
        title.add(
          label(this, 0, 52, def.title[1], { size: 108, color: '#FFC93C', strokeThickness: 16 }),
        );
      }
      title.setScale(0).setAngle(def.logo ? 0 : -3);
      this.tweens.add({ targets: title, scale: 1, duration: 550, ease: 'Back.Out' });
      // 标志图闲置时轻轻呼吸（规范 6：物件要"活着"）
      if (def.logo)
        this.tweens.add({
          targets: title,
          scale: 1.025,
          delay: 650,
          duration: 1400,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.InOut',
        });
      label(this, W / 2, def.tagline === 'bottom' ? H - 48 : 350, t(`games.${def.gameId}.short`), {
        size: 30,
        color: '#FFF4DC',
        maxWidth: W - 90,
      });
    }

    private move(d: number, save: StageSave) {
      const max = Math.min(def.maxStage ?? STAGE_MAX, save.cleared + 1);
      this.pick = Phaser.Math.Wrap(this.pick - 1 + d, 0, max) + 1;
      this.refresh(save);
    }

    private refresh(save: StageSave) {
      const big = this.pick % 10 === 0;
      this.stageText.setText(`${t('td.stage', { n: num(this.pick) })}${big ? ' ★' : ''}`);
      this.starsBox?.destroy();
      this.starsBox = starRow(
        this,
        this.scale.width / 2,
        this.panelY + 14,
        save.stars[this.pick - 1] ?? 0,
        36,
      );
    }
  };
}

export interface ReviveOpts {
  title: string;
  body: string;
  /** 花哪种道具，默认复活。 */
  item?: SunItem;
  /** 本局第几次复活（服务端按次数计价）；其他道具不传。 */
  level?: number;
  onRevive: () => void;
  onGiveUp: () => void;
}

/** 失败时先问要不要花 Sun 复活。 */
export function showRevive(scene: Phaser.Scene, o: ReviveOpts) {
  // 这一局复活拿不到了（花 Sun 的 1 次和视频次数都用完）：直接结算
  if (!canGet(o.item ?? 'revive')) {
    o.onGiveUp();
    return;
  }
  const { width: W, height: H } = scene.scale;
  const shade = dim(scene, 0.55).setDepth(800);
  const panel = scene.add.container(W / 2, H / 2).setDepth(801);
  panel.add(makePanel(scene, 600, 540));
  panel.add(label(scene, 0, -190, o.title, { size: 52, color: INK, stroke: false, maxWidth: 520 }));
  panel.add(
    label(scene, 0, -100, o.body, { size: 28, color: '#5a6690', stroke: false, wrap: 500 }),
  );
  const close = () => {
    shade.destroy();
    panel.destroy();
  };
  let busy = false;
  const item = o.item ?? 'revive';
  const btn = spendButton(
    scene,
    0,
    30,
    item,
    o.level,
    () => {
      if (busy) return;
      busy = true;
      void spend(item, o.level).then((r) => {
        busy = false;
        if (r === 'ok') {
          close();
          Sfx.play('sun_spend');
          o.onRevive();
        } else if (r === 'error') toast(scene, spendError(item));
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
        close();
        o.onGiveUp();
      },
      { width: 360, height: 88, style: 'plain' },
    ),
  );
  popIn(scene, panel);
}

export interface ResultOpts {
  gameId: string;
  stage: number;
  endless: boolean;
  won: boolean;
  stars: number;
  score: number;
  /** 用时（毫秒），只有记录榜比最快用时的游戏传。 */
  timeMs?: number;
  /** 失败原因一行字（可选）。 */
  reason?: string;
  /** 一共几关（默认 STAGE_MAX = 999）。 */
  maxStage?: number;
  /** 面板最下面多一个按钮（可选），按下后做什么由游戏定；done() 把按钮收掉。 */
  extra?: { label: string; onClick: (done: () => void) => void };
}

/** 结算：记星星和最高分、上报进度、给出下一步。 */
export function showResult(scene: Phaser.Scene, o: ResultOpts) {
  const { width: W, height: H } = scene.scale;
  const MAX = o.maxStage ?? STAGE_MAX;
  const save = loadProgress(o.gameId, MAX);
  let newBest = false;
  if (o.endless) {
    newBest = o.score > save.best;
    save.best = Math.max(save.best, o.score);
  } else if (o.won) recordStage(save, o.stage, o.stars);
  storeProgress(o.gameId, save);
  const level = o.endless ? Math.max(1, save.cleared) : o.stage;
  SunSDK.reportProgress({ level, score: o.score, cleared: save.cleared });
  SunSDK.gameOver({
    level,
    score: o.score,
    cleared: save.cleared,
    timeMs: o.timeMs,
    // 闯关报输赢（大厅记进这一局，算真实通过率）；无尽模式没有输赢
    ...(o.endless ? {} : { won: o.won }),
  });
  if (o.won || newBest) {
    Sfx.play('win');
    confetti(scene, 90);
  } else Sfx.play('lose', { volume: 0.7 });

  dim(scene, 0.55).setDepth(800);
  const panel = scene.add.container(W / 2, H / 2).setDepth(801);
  const canBuySkip = !o.won && !o.endless && sdkReady();
  const ph = 600 + (canBuySkip ? 100 : 0) + (o.extra ? 110 : 0);
  const top = -300; // 面板上沿；有跳关按钮时面板往下加长
  panel.setY(H / 2 - (ph - 600) / 2);
  panel.add(makePanel(scene, 600, ph).setY(top + ph / 2));
  const title = o.endless ? t('td.endlessOver') : o.won ? t('td.stageClear') : t('td.failed');
  panel.add(label(scene, 0, -230, title, { size: 54, color: INK, stroke: false, maxWidth: 520 }));
  panel.add(
    label(scene, 0, -164, o.endless ? t('td.endless') : t('td.stage', { n: num(o.stage) }), {
      size: 32,
      color: '#5a6690',
      stroke: false,
    }),
  );
  if (o.won) panel.add(starRow(scene, 0, -76, o.stars, 76, true));
  else if (newBest)
    panel.add(
      label(scene, 0, -86, t('common.new_best'), { size: 42, color: '#5BBA47', stroke: false }),
    );
  else if (o.reason)
    panel.add(
      label(scene, 0, -86, o.reason, { size: 30, color: '#E84A7F', stroke: false, wrap: 520 }),
    );
  panel.add(
    label(scene, 0, 10, `${t('common.score')}: ${fmtBig(o.score)}`, {
      size: 44,
      color: '#F2542D',
      stroke: false,
    }),
  );

  const next = Math.min(MAX, o.stage + 1);
  if (o.won && !o.endless && o.stage < MAX) {
    panel.add(
      makeButton(
        scene,
        0,
        150,
        t('common.next_level'),
        () => goto(scene, 'Game', { stage: next }),
        {
          width: 440,
          height: 108,
          icon: 'btn_play',
        },
      ),
    );
  } else {
    panel.add(
      makeButton(
        scene,
        0,
        150,
        t('common.retry'),
        () => goto(scene, 'Game', o.endless ? { endless: true } : { stage: o.stage }),
        { width: 440, height: 108, icon: 'btn_retry' },
      ),
    );
  }
  panel.add(cornerButton(scene, 'left', 600, top, 'btn_home', () => goto(scene, 'Menu')));
  if (canBuySkip) {
    panel.add(
      spendButton(
        scene,
        0,
        290,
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
              const s = loadProgress(o.gameId, MAX);
              recordStage(s, o.stage, 0); // 跳过的关没有星，下一关就不能再跳
              storeProgress(o.gameId, s);
              goto(scene, 'Game', { stage: next });
            } else if (r === 'error') toast(scene, spendError());
          });
        },
        { width: 440, height: 92, fontSize: 30, style: 'secondary' },
      ),
    );
  }
  if (o.extra) {
    const ex = o.extra;
    const btn = makeButton(
      scene,
      0,
      canBuySkip ? 392 : 280,
      ex.label,
      () => ex.onClick(() => btn.destroy()),
      { width: 480, height: 92, fontSize: 28, style: 'secondary' },
    );
    panel.add(btn);
  }
  popIn(scene, panel);
}
