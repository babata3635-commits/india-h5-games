import Phaser from 'phaser';
import { Sfx } from './audio';
import { CREAM, GOLD, INK, confetti } from './fx';
import { num, t } from './i18n';
import { getParty, type Party, type PartyMsg } from './party';
import { avatar, countdown, emoteBar, memberColor, popEmote } from './partyui';
import { SunSDK } from './sdk';
export { raceLevelAt } from './racelevel';
import { dim, iconButton, label, makeButton, makePanel, popIn, toast } from './ui';

/**
 * 好友限时比分（动作类游戏通用）：同一个种子、同一段时间各打各的，客户端报分。
 *
 * 用法（游戏场景 create 里，data.party 为真时）：
 *   this.race = startRace(this, { onStop: () => …停止操作… }); 用 this.race.seed 布置关卡
 *   分数变了 → this.race.report(score)；自己死了/打完了 → this.race.finish(score)
 * 计时条、对手分数、倒计时、时间到、结算、再来一局、离开都在叠加场景 'Race' 里，
 * 游戏场景只管玩。倒计时期间和结束后游戏场景是暂停的。
 */
export interface RaceHooks {
  /** 时间到或自己结束：停止操作（场景随后会被暂停） */
  onStop?(): void;
  /** 顶部比分条的 y，默认 58（游戏在比分模式下不放暂停键、Sun 余额那一行） */
  barY?: number;
}

export interface RaceCtl {
  /** 当前分数（变了就调，内部限频） */
  report(score: number): void;
  /** 自己这局结束了（死了 / 打完了）：报最终分，等别人 */
  finish(score: number): void;
  /** 比赛还在进行（倒计时结束、没到时间、自己没结束） */
  readonly live: boolean;
  /** 本局种子（所有人一样）：create 里直接用它布置关卡 */
  readonly seed: number;
}

interface RaceData {
  game: string;
  hooks: RaceHooks;
  ctl: Ctl;
}

class Ctl implements RaceCtl {
  party: Party;
  overlay: RaceScene | null = null;
  score = 0;
  sent = -1;
  sentAt = 0;
  done = false;
  going = false;
  timeUp = false;
  seed: number;
  hooks: RaceHooks = {};
  private pending: ReturnType<typeof setTimeout> | null = null;

  constructor(party: Party) {
    this.party = party;
    this.seed = party.raceSeed ?? 1;
  }

  get live() {
    return this.going && !this.done && !this.timeUp;
  }

  report(score: number) {
    if (this.done || this.timeUp) return;
    this.score = Math.max(this.score, Math.floor(score));
    this.flush();
  }

  /** 限频发分：至少隔 300ms，最后一次一定发出去 */
  flush() {
    if (!this.going || this.score === this.sent || this.pending) return;
    const wait = 300 - (Date.now() - this.sentAt);
    if (wait > 0) {
      this.pending = setTimeout(() => {
        this.pending = null;
        this.flush();
      }, wait);
      return;
    }
    if (this.party.send({ t: 'score', score: this.score })) {
      this.sent = this.score;
      this.sentAt = Date.now();
    }
  }

  finish(score: number) {
    if (this.done) return;
    this.score = Math.max(this.score, Math.floor(score));
    this.done = true;
    this.sendFinal();
    this.overlay?.stopGame(t('party.yourScore', { n: num(this.score) }), false);
  }

  sendFinal() {
    if (this.pending) clearTimeout(this.pending);
    this.pending = null;
    this.party.send({ t: 'score', score: this.score, over: true });
  }
}

/** 在游戏场景里开好友比分；没有房间时返回 null */
export function startRace(scene: Phaser.Scene, hooks: RaceHooks = {}): RaceCtl | null {
  const party = getParty();
  if (!party) return null;
  const ctl = new Ctl(party);
  ctl.hooks = hooks;
  active = ctl;
  scene.scene.launch('Race', { game: scene.scene.key, hooks, ctl } satisfies RaceData);
  scene.scene.bringToTop('Race');
  return ctl;
}

let active: Ctl | null = null;

/**
 * 同一局里游戏场景重启（益智类连闯关：解完一关重启场景进下一关）时接着用原来的比分层，
 * 不重新倒计时。这一局已经结束 / 比分层不在了就返回 null（调用方再 startRace）。
 */
export function continueRace(scene: Phaser.Scene, hooks: RaceHooks = {}): RaceCtl | null {
  const ctl = active;
  const party = getParty();
  if (!ctl || !party || ctl.party !== party || ctl.seed !== party.raceSeed) return null;
  if (!ctl.overlay || !scene.scene.isActive('Race')) return null;
  ctl.hooks.onStop = hooks.onStop;
  scene.scene.bringToTop('Race');
  return ctl;
}

interface Chip {
  c: Phaser.GameObjects.Container;
  score: Phaser.GameObjects.Text;
  pid: string;
}

/** 叠在游戏上面的比分层 */
export class RaceScene extends Phaser.Scene {
  private d!: RaceData;
  private round = 0;
  private endAt = 0;
  private timer!: Phaser.GameObjects.Text;
  private chips: Chip[] = [];
  private ended = false;
  private box: Phaser.GameObjects.Container | null = null;
  private offs: Array<() => void> = [];

  constructor() {
    super('Race');
  }

  init(d: RaceData) {
    this.d = d;
    this.round = 0;
    this.chips = [];
    this.ended = false;
    this.box = null;
    this.offs = [];
    d.ctl.overlay = this;
  }

  create() {
    const party = this.d.ctl.party;
    this.offs.push(
      party.follow((m) => this.onMsg(m)),
      party.on('emote', (m) => {
        const chip = this.chips.find((c) => c.pid === m.pid);
        if (chip) popEmote(this, chip.c.x, chip.c.y + 60, m.e as number);
        else if (m.pid === party.me) popEmote(this, this.scale.width / 2, 260, m.e as number);
      }),
      party.on('offline', () => this.timer?.setColor('#FFB4A2')),
      party.on('online', () => {
        this.timer?.setColor('#FFFFFF');
        // 断线期间可能丢了分：补发
        const ctl = this.d.ctl;
        ctl.sent = -1;
        if (ctl.done || ctl.timeUp) ctl.sendFinal();
        else ctl.flush();
      }),
    );
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.offs.forEach((f) => f());
      if (this.d.ctl.overlay === this) this.d.ctl.overlay = null;
    });
  }

  private get gameScene() {
    return this.scene.get(this.d.game);
  }

  private onMsg(m: PartyMsg) {
    if (m.t === 'race:start') {
      const round = m.round as number;
      if (this.round && round !== this.round) {
        // 房主点了“再来一局”：整局重开
        this.scene.stop(this.d.game);
        this.scene.start(this.d.game, { party: true });
        return;
      }
      if (this.round) return; // 重连：继续打，online 时已补发分数
      this.round = round;
      this.begin(m);
    } else if (m.t === 'race:score') this.onScore(m);
    else if (m.t === 'race:end') {
      this.stopGame(null, true);
      this.time.delayedCall(300, () => this.results(m));
    }
  }

  private begin(m: PartyMsg) {
    const { width: W } = this.scale;
    const y = this.d.hooks.barY ?? 58;
    this.endAt = Date.now() + (m.endIn as number);

    // 计时（左）+ 对手分数（右边一排）+ 离开
    const tbg = this.add.graphics();
    tbg.fillStyle(0x120c2a, 0.75).fillRoundedRect(100, y - 28, 128, 56, 28);
    this.timer = label(this, 164, y, '', { size: 30, color: '#FFFFFF' });
    const party = this.d.ctl.party;
    const scores = new Map(
      (m.scores as Array<{ pid: string; score: number }>).map((x) => [x.pid, x.score]),
    );
    const others = (party.room?.members ?? []).filter((x) => x.pid !== party.me);
    const n = Math.max(1, others.length);
    const left = 236;
    const cw = Math.min(170, (W - left - 12) / n);
    others.forEach((mb, i) => {
      const c = this.add.container(left + cw * i + cw / 2, y);
      const bg = this.add.graphics();
      bg.fillStyle(0x1d2b53, 0.75).fillRoundedRect(-cw / 2 + 4, -26, cw - 8, 52, 26);
      c.add(bg);
      c.add(avatar(this, -cw / 2 + 30, 0, mb, 40, memberColor(party, mb.pid)));
      const sc = label(this, 14, 0, num(scores.get(mb.pid) ?? 0), {
        size: 24,
        color: '#FFFFFF',
        maxWidth: cw - 70,
      });
      c.add(sc);
      this.chips.push({ c, score: sc, pid: mb.pid });
    });
    this.time.addEvent({ delay: 250, loop: true, callback: () => this.tick() });
    this.tick();
    this.addHomeButton(56, y);

    const startIn = m.startIn as number;
    if (startIn > 0) {
      this.scene.pause(this.d.game);
      countdown(this, startIn, () => this.go());
    } else this.go();
  }

  private go() {
    if (this.ended || this.d.ctl.timeUp) return;
    this.d.ctl.going = true;
    if (this.scene.isPaused(this.d.game)) this.scene.resume(this.d.game);
    this.d.ctl.flush();
  }

  private tick() {
    const left = Math.max(0, this.endAt - Date.now());
    const sec = Math.ceil(left / 1000);
    this.timer.setText(`⏱ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);
    if (sec <= 10) this.timer.setColor('#FF6B5B');
    if (sec <= 10 && sec > 0 && left % 1000 > 750) Sfx.play('ui_click', { volume: 0.4 });
    const ctl = this.d.ctl;
    if (left <= 0 && !ctl.timeUp && !this.ended) {
      ctl.timeUp = true;
      if (!ctl.done) {
        ctl.sendFinal();
        this.stopGame(`${t('party.timeUp')} ${num(ctl.score)}`, false);
      }
    }
  }

  private onScore(m: PartyMsg) {
    const chip = this.chips.find((c) => c.pid === m.pid);
    if (!chip) return;
    chip.score.setText(num(m.score as number));
    this.tweens.add({ targets: chip.c, scale: 1.1, duration: 90, yoyo: true });
    if (m.over) chip.c.setAlpha(0.55);
  }

  /** 停下游戏场景；text 不为空时显示“等别人” */
  stopGame(text: string | null, quiet: boolean) {
    const ctl = this.d.ctl;
    if (!quiet && !this.box) Sfx.play('gameover', { volume: 0.5 });
    ctl.going = false;
    try {
      this.d.hooks.onStop?.();
    } catch {
      /* 游戏自己的停止逻辑出错也不能挡住结算 */
    }
    const g = this.gameScene;
    if (g && this.scene.isActive(this.d.game)) {
      // 停在闪屏 / 震屏中间会一直卡着那一帧
      g.cameras.main.resetFX();
      this.scene.pause(this.d.game);
    }
    if (text === null || this.box || this.ended) return;
    const { width: W, height: H } = this.scale;
    const box = this.add.container(W / 2, H / 2).setDepth(280);
    const bg = this.add.graphics();
    bg.fillStyle(0x120c2a, 0.85).fillRoundedRect(-300, -100, 600, 200, 36);
    box.add(bg);
    box.add(label(this, 0, -34, text, { size: 40, color: GOLD, maxWidth: 560 }));
    box.add(label(this, 0, 36, t('party.waitOthers'), { size: 26, color: CREAM }));
    popIn(this, box);
    this.box = box;
    this.add.existing(emoteBar(this, ctl.party, W / 2, H - 80, 60).setDepth(282));
  }

  private leaveTo(key: string, data?: object) {
    this.scene.stop(this.d.game);
    this.scene.start(key, data);
  }

  private results(m: PartyMsg) {
    if (this.ended) return;
    this.ended = true;
    this.box?.destroy();
    const party = this.d.ctl.party;
    const { width: W, height: H } = this.scale;
    const rows = m.results as Array<{ pid: string; name: string; score: number; place: number }>;
    const mine = rows.find((r) => r.pid === party.me);
    const won = mine?.place === 1;
    Sfx.play(won ? 'win' : 'gameover', { volume: 0.7 });
    if (won) confetti(this, 120);
    dim(this, 0.6).setDepth(300);
    const ph = 330 + rows.length * 84;
    const panel = this.add.container(W / 2, H / 2 - 40).setDepth(301);
    panel.add(makePanel(this, 640, ph));
    let y = -ph / 2 + 64;
    panel.add(
      label(this, 0, y, won ? t('party.youWin') : t('party.place', { n: mine?.place ?? '-' }), {
        size: 50,
        color: INK,
        stroke: false,
      }),
    );
    y += 76;
    for (const r of rows) {
      const me = r.pid === party.me;
      const g = this.add.graphics();
      g.fillStyle(me ? 0xffc93c : 0x1d2b53, me ? 0.45 : 0.08).fillRoundedRect(
        -290,
        y - 36,
        580,
        72,
        20,
      );
      panel.add(g);
      const medal =
        r.place === 1 ? '🥇' : r.place === 2 ? '🥈' : r.place === 3 ? '🥉' : `#${r.place}`;
      panel.add(label(this, -250, y, medal, { size: 34, color: INK, stroke: false }));
      panel.add(avatar(this, -185, y, r, 54, memberColor(party, r.pid)));
      panel.add(
        label(this, -145, y, r.name, {
          size: 30,
          color: INK,
          stroke: false,
          align: 'left',
          maxWidth: 260,
        }).setOrigin(0, 0.5),
      );
      panel.add(
        label(this, 270, y, num(r.score), { size: 34, color: '#F2542D', stroke: false }).setOrigin(
          1,
          0.5,
        ),
      );
      y += 84;
    }
    const by = ph / 2 - 150;
    panel.add(
      party.isHost
        ? makeButton(this, 0, by, t('party.rematch'), () => party.send({ t: 'start' }), {
            width: 420,
            height: 96,
            icon: 'btn_retry',
          })
        : label(this, 0, by, t('party.waitRematch'), {
            size: 28,
            color: '#5a6690',
            stroke: false,
            wrap: 560,
          }),
    );
    panel.add(
      makeButton(
        this,
        -150,
        by + 100,
        t('party.share'),
        () =>
          SunSDK.share({
            kind: 'score',
            score: mine?.score ?? 0,
            detail: t('party.shareDetail', { place: mine?.place ?? '-', n: rows.length }),
          }),
        { width: 270, height: 84, fontSize: 28, style: 'secondary' },
      ),
    );
    panel.add(
      makeButton(
        this,
        150,
        by + 100,
        t('party.leave'),
        () => {
          party.leave();
          this.leaveTo('Menu');
        },
        { width: 250, height: 84, fontSize: 28, style: 'plain' },
      ),
    );
    popIn(this, panel);
    this.add.existing(emoteBar(this, party, W / 2, H - 70, 60).setDepth(302));
    makeButton(
      this,
      W / 2,
      H / 2 + ph / 2 + 10,
      t('party.room'),
      () => this.leaveTo('Party', { back: true }),
      { width: 280, height: 72, fontSize: 26, style: 'secondary' },
    ).setDepth(302);
  }

  /** 对局中离开（游戏自己的“返回”按钮调） */
  confirmLeave() {
    const { width: W, height: H } = this.scale;
    const shade = dim(this, 0.55).setDepth(400);
    const panel = this.add.container(W / 2, H / 2).setDepth(401);
    panel.add(makePanel(this, 560, 360));
    panel.add(
      label(this, 0, -90, t('party.leaveAsk'), { size: 38, color: INK, stroke: false, wrap: 480 }),
    );
    panel.add(
      makeButton(
        this,
        -130,
        80,
        t('party.leave'),
        () => {
          this.d.ctl.party.leave();
          this.leaveTo('Menu');
        },
        { width: 230, height: 88, style: 'plain' },
      ),
    );
    panel.add(
      makeButton(
        this,
        130,
        80,
        t('common.resume'),
        () => {
          shade.destroy();
          panel.destroy();
        },
        { width: 230, height: 88 },
      ),
    );
    popIn(this, panel);
  }

  /** 叠加层自带一个“离开”按钮（左上角），游戏场景里不用再放暂停键 */
  addHomeButton(x = 56, y = 58) {
    iconButton(this, x, y, 'btn_home', () => this.confirmLeave(), 72).setDepth(250);
  }
}

/** 给 toast 用：叠加层还在时显示在叠加层上 */
export function raceToast(scene: Phaser.Scene, s: string) {
  const o = scene.scene.get('Race');
  toast(o && scene.scene.isActive('Race') ? o : scene, s);
}
