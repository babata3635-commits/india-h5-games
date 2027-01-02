import Phaser from 'phaser';
import uiAtlas from '../../../content/art/ui/ui.json';
import uiImage from '../../../content/art/ui/ui.webp';
import { Sfx, loadSfxInBackground, queueCommonAudio } from './audio';
import { loadLateFonts, whenFontsReady } from './boot';
import { FONT, makeFxTextures } from './fx';
import { cycleHdPref, hdAvailable, hdPref, type GfxPref } from './hd';
import { t } from './i18n';
import { SunSDK, initSdk, setFreeKit, type FreeKit } from './sdk';
import { audioButtons, dim, iconButton, label, makeButton, makePanel, popIn } from './ui';

export interface BootHooks {
  gameId: string;
  /** 排队加载本游戏的资源 */
  preload(scene: Phaser.Scene): void;
  /** 资源就绪后创建动画等 */
  create?(scene: Phaser.Scene): void;
  /** 加载完进哪个场景；函数 = 加载完那一刻再决定，可以带场景数据 */
  next: string | (() => { scene: string; data?: object });
  /**
   * 「看广告换道具」开着时每局送几个（docs/contracts/item-ads.md）。没开时不起作用。
   * 复活、跳关不要写进来：复活只能看广告，跳关只能花 Sun。
   */
  freeKit?: FreeKit;
}

/** 加载场景：进度条 + 共享 UI 图集/音效 + SDK 初始化。 */
export function makeBootScene(hooks: BootHooks) {
  return class BootScene extends Phaser.Scene {
    constructor() {
      super('Boot');
    }

    preload() {
      const { width: W, height: H } = this.scale;
      const barW = Math.min(W * 0.6, 460);
      const tx = this.add
        .text(W / 2, H / 2 - 56, t('common.loading'), {
          fontFamily: FONT,
          fontSize: '40px',
          fontStyle: 'bold',
          color: '#FFF4DC',
        })
        .setOrigin(0.5);
      const g = this.add.graphics();
      g.fillStyle(0x000000, 0.3).fillRoundedRect(W / 2 - barW / 2, H / 2, barW, 28, 14);
      const bar = this.add.graphics();
      this.load.on('progress', (p: number) => {
        bar.clear();
        bar
          .fillStyle(0xffc93c, 1)
          .fillRoundedRect(W / 2 - barW / 2 + 4, H / 2 + 4, Math.max(20, (barW - 8) * p), 20, 10);
      });
      this.load.on('complete', () => tx.setText('100%'));

      this.load.atlas('ui', uiImage, uiAtlas as object);
      queueCommonAudio(this);
      hooks.preload(this);
    }

    create() {
      makeFxTextures(this);
      loadSfxInBackground(this.game); // 音效不占加载条：现在开始在后台下
      Sfx.music(); // 音乐文件不在这里等：后台下载，好了再响（见 audio.ts）
      hooks.create?.(this);
      setFreeKit(hooks.gameId, hooks.freeKit ?? {});
      // SDK 初始化和字体在页面一打开就开始了（见 boot.ts 的 startGame），这里通常已经好了。
      // SDK 最多再等 4 秒；失败也能玩（只是不能花 Sun）。大厅让游戏抢跑加载后，游戏可能比大厅的
      // 钱包请求先好，所以等得比以前（1.5 秒）久一点；不在大厅里打开时 init 立刻失败，不会白等。
      const timeout = new Promise((r) => setTimeout(r, 4000));
      void Promise.all([Promise.race([initSdk(hooks.gameId), timeout]), whenFontsReady()]).then(
        () => {
          SunSDK.reportStep('ready'); // 菜单出来、能玩了（大厅统计打开速度）
          loadLateFonts();
          const next = typeof hooks.next === 'string' ? { scene: hooks.next } : hooks.next();
          this.scene.start(next.scene, 'data' in next ? next.data : undefined);
        },
      );
    }
  };
}

export interface PauseData {
  /** 被暂停的场景 */
  from: string;
  home: string;
  /** 提供则显示“重来”按钮 */
  restart?: () => void;
}

/** 暂停浮层：盖在游戏场景上。 */
export class PauseScene extends Phaser.Scene {
  constructor() {
    super('Pause');
  }

  create(data: PauseData) {
    const { width: W, height: H } = this.scale;
    dim(this);
    const hasRestart = !!data.restart;
    const ph = hasRestart ? 600 : 490;
    const panel = this.add.container(W / 2, H / 2);
    panel.add(makePanel(this, 540, ph));
    panel.add(label(this, 0, -ph / 2 + 80, t('common.paused'), { size: 60, color: '#1D2B53' }));
    let y = -ph / 2 + 200;
    panel.add(
      makeButton(this, 0, y, t('common.resume'), () => this.resumeGame(data), {
        width: 400,
        icon: 'btn_play',
      }),
    );
    if (hasRestart) {
      y += 118;
      panel.add(
        makeButton(
          this,
          0,
          y,
          t('common.retry'),
          () => {
            this.scene.stop();
            data.restart!();
          },
          { width: 400, style: 'secondary', height: 88 },
        ),
      );
    }
    y += 112;
    panel.add(
      makeButton(
        this,
        0,
        y,
        t('common.home'),
        () => {
          this.scene.stop(data.from);
          this.scene.start(data.home);
        },
        { width: 400, style: 'secondary', height: 88 },
      ),
    );
    if (hdAvailable()) {
      // 有高画质档的游戏：音乐、声音、HD 三个开关一排居中
      panel.add(audioButtons(this, -40, y + 100, 72));
      panel.add(hdButton(this, 112, y + 100));
    } else {
      panel.add(audioButtons(this, 43, y + 100, 72));
    }
    panel.add(iconButton(this, 250, -ph / 2 + 20, 'btn_close', () => this.resumeGame(data), 64));
    popIn(this, panel);
  }

  private resumeGame(data: PauseData) {
    this.scene.stop();
    this.scene.resume(data.from);
  }
}

const HD_LABEL: Record<GfxPref, string> = {
  auto: 'common.hd_auto',
  high: 'common.hd_on',
  normal: 'common.hd_off',
};

/** 画质开关：HD 自动 → 开 → 关（见 hd.ts） */
function hdButton(scene: Phaser.Scene, x: number, y: number) {
  const btn = makeButton(
    scene,
    x,
    y,
    t(HD_LABEL[hdPref()]),
    () => {
      const tx = btn.list.find((o) => o instanceof Phaser.GameObjects.Text);
      tx?.setText(t(HD_LABEL[cycleHdPref()]));
    },
    { width: 176, height: 72, style: 'secondary', fontSize: 28 },
  );
  return btn;
}

/**
 * 给游戏场景接上暂停：
 * - 大厅弹窗（确认扣费、兑换 Key）时冻结场景，关掉后恢复；
 * - 切到后台时弹出暂停浮层（autoOverlay）。
 */
export function bindPause(scene: Phaser.Scene, data: Omit<PauseData, 'from'>, autoOverlay = true) {
  const key = scene.scene.key;
  let hostPaused = false;
  // 恢复已经排队、下一帧才生效。大厅从一个弹窗换到另一个（选了看视频）时，恢复和暂停会在同一帧里到
  let resuming = false;
  const open = () => {
    if (!scene.scene.isActive(key)) return;
    scene.scene.pause();
    scene.scene.launch('Pause', { ...data, from: key });
  };
  const offs = [
    SunSDK.onPause(() => {
      if (!scene.scene.isActive(key) && !resuming) return;
      resuming = false;
      hostPaused = true;
      scene.scene.pause();
    }),
    SunSDK.onResume(() => {
      if (!hostPaused) return;
      hostPaused = false;
      if (scene.scene.isActive('Pause')) return;
      resuming = !scene.scene.isActive(key);
      scene.scene.resume(key);
    }),
  ];
  const onVis = () => {
    if (document.hidden && autoOverlay) open();
  };
  document.addEventListener('visibilitychange', onVis);
  const resumed = () => (resuming = false);
  scene.events.on(Phaser.Scenes.Events.RESUME, resumed);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    offs.forEach((off) => off());
    scene.events.off(Phaser.Scenes.Events.RESUME, resumed);
    document.removeEventListener('visibilitychange', onVis);
  });
  return open;
}
