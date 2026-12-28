import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { reportPanelCorner } from '../../../_kit/src/panelcorner';
import { burst, confetti, fadeIn, floatText, goto, INK } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import { payEntry, sdkReady, spend, SunSDK, spendError } from '../../../_kit/src/sdk';
import { saveJSON } from '../../../_kit/src/storage';
import { showRevive } from '../../../_kit/src/stageui';
import { addBackground } from '../../../_kit/src/tdui';
import {
  dim,
  iconButton,
  itemChip,
  label,
  makeButton,
  makePanel,
  popIn,
  sunPill,
  toast,
} from '../../../_kit/src/ui';
import { chooseMove } from '../logic/ai';
import { HOME, LAST_TRACK, cellOf, isSafe, stackOffsets, type Pt } from '../logic/board';
import { applyResult, rankOf, resultOf, seatsForRank } from '../logic/career';
import {
  applyShield,
  createMatch,
  current,
  distinctMoves,
  isForfeit,
  legalMoves,
  move,
  passTurn,
  placements,
  playerOf,
  revivable,
  revive,
  roll,
  type GameEvent,
  type MatchState,
} from '../logic/rules';
import {
  ATLAS,
  COLOR_CSS,
  COLOR_HEX,
  HUMAN_AV,
  MAX_REROLL,
  MAX_REVIVE,
  MAX_SHIELD,
  RIVALS,
  SAVE_KEY,
} from '../def';
import { loadSave } from './MenuScene';
import { getParty, type Party, type PartyMsg } from '../../../_kit/src/party';
import { countdown, emoteBar, popEmote } from '../../../_kit/src/partyui';
import { SunSDK as Sdk } from '../../../_kit/src/sdk';

const HUMAN = 0;
const HOP_MS = 115;
/** 人类掷完骰只有一种走法时，等这么久自动走（期间可以点重掷）。 */
const AUTO_MS = 900;
/** 消息到了这么久还没轮到处理，说明客户端落后了 */
const LAG_MS = 1500;

interface Seat {
  color: number;
  name: string;
  av: string;
  card: Phaser.GameObjects.Container;
  glow: Phaser.GameObjects.Graphics;
  die: Phaser.GameObjects.Image;
  dots: Phaser.GameObjects.Image[];
}

type Choice = { k: 'move'; token: number } | { k: 'reroll' } | { k: 'auto' };

/** Goti Raja 对局：掷骰、走子动画、吃子、Sun 道具（重掷 / 护盾 / 复活）。 */
export class GameScene extends Phaser.Scene {
  private s!: MatchState;
  private tokensN: 2 | 4 = 4;
  private bx = 0;
  private by = 0;
  private cs = 46;
  private gotis = new Map<string, Phaser.GameObjects.Image>();
  private bubbles = new Map<string, Phaser.GameObjects.Image>();
  private seats = new Map<number, Seat>();
  private rings: Phaser.GameObjects.Image[] = [];
  private status!: Phaser.GameObjects.Text;
  private hand!: Phaser.GameObjects.Image;
  private rerollChip?: ReturnType<typeof itemChip>;
  private shieldChip?: ReturnType<typeof itemChip>;
  private rerolls = 0;
  private shields = 0;
  private revives = 0;
  private shieldMode = false;
  private busy = false;
  private ended = false;
  private seenJodi = false;
  /** 当前等待人类输入的回调。 */
  private waitRoll: (() => void) | null = null;
  private waitChoice: ((c: Choice) => void) | null = null;
  private selectable: number[] = [];
  private rank = 0;
  /** 我的颜色（单机永远是 0；好友对战看座位） */
  private me = HUMAN;
  /** 好友对战：房间、座位名字、已处理的动作序号 */
  private net: Party | null = null;
  private netNames = new Map<number, string>();
  private netBots = new Set<number>();
  private netQueue: PartyMsg[] = [];
  /** 每条消息到达的时间（和 netQueue 一一对应）：判断是不是落后了 */
  private netAt: number[] = [];
  private netBusy = false;
  private netSeq = 0;
  private netRound = 0;
  /** 等我掷骰 / 选子（已发出的不重复发） */
  private netAwait: 'roll' | 'move' | null = null;
  /** 开局倒计时结束后才开始播服务器的动作 */
  private netReady = false;
  /** 场景已关闭（重开 / 离开），不再播 */
  private netGone = false;
  private netPids = new Map<number, string>();
  private turnBar?: Phaser.GameObjects.Graphics;
  /** 自己被托管时的提示条（点屏幕拿回座位） */
  private autoBanner?: Phaser.GameObjects.Container;
  private backAt = 0;
  private offs: Array<() => void> = [];

  constructor() {
    super('Game');
  }

  /** 读档续玩：不再收开局费 */
  private resumed = false;

  init(data: { tokens?: 2 | 4; resume?: boolean; party?: boolean }) {
    this.resumed = false;
    this.net = data.party ? getParty() : null;
    this.me = HUMAN;
    this.netNames = new Map();
    this.netBots = new Set();
    this.netQueue = [];
    this.netAt = [];
    this.netBusy = false;
    this.netSeq = 0;
    this.netAwait = null;
    this.netReady = false;
    this.netGone = false;
    this.netPids = new Map();
    this.offs = [];
    this.tokensN = data.tokens === 2 ? 2 : 4;
    this.gotis = new Map();
    this.bubbles = new Map();
    this.seats = new Map();
    this.rings = [];
    this.rerolls = this.shields = this.revives = 0;
    this.shieldMode = false;
    this.busy = false;
    this.ended = false;
    this.seenJodi = false;
    this.waitRoll = null;
    this.waitChoice = null;
    this.selectable = [];
    const save = loadSave();
    this.rank = rankOf(save.trophies).id;
    if (this.net) {
      this.initNet(this.net);
      return;
    }
    if (data.resume && save.resume && save.resume.phase !== 'over') {
      this.s = save.resume;
      this.tokensN = this.s.tokens;
      this.resumed = true;
    } else {
      this.s = createMatch({
        seats: seatsForRank(this.rank, HUMAN),
        tokens: this.tokensN,
        seed: (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0,
      });
    }
  }

  create() {
    if (!this.net && !this.resumed) payEntry(this);
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    addBackground(this, 'bg_goti');
    this.add.rectangle(0, 0, W, H, 0x120c2a, 0.3).setOrigin(0);
    Sfx.music();

    // 棋盘：宽度铺满，竖直方向放在两排玩家卡中间
    const B = W - 20;
    this.cs = B / 15;
    this.bx = (W - B) / 2;
    const free = H - 260 - 330;
    this.by = 230 + Math.max(0, (free - B) / 2);
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.35).fillRoundedRect(this.bx - 4, this.by + 6, B + 8, B + 8, 28);
    g.fillStyle(0x8a5a35, 1).fillRoundedRect(this.bx - 8, this.by - 8, B + 16, B + 16, 30);
    g.lineStyle(4, INK_N, 1).strokeRoundedRect(this.bx - 8, this.by - 8, B + 16, B + 16, 30);
    // 好友对战：转动棋盘，让自己的营地总在左下角
    this.add
      .image(this.bx + B / 2, this.by + B / 2, 'board')
      .setDisplaySize(B, B)
      .setAngle(-90 * this.me);

    this.buildSeats();
    for (const p of this.s.players)
      for (let i = 0; i < this.s.tokens; i++) {
        const img = this.add
          .image(0, 0, ATLAS, `goti_${p.color}`)
          .setOrigin(0.5, 0.86)
          .setScale(this.tokScale());
        this.gotis.set(key(p.color, i), img);
        if (p.shield[i]! > 0) this.addBubble(p.color, i);
      }
    this.layout(false);

    this.status = label(this, W / 2, this.by + B + 150, '', {
      size: 30,
      color: '#FFF4DC',
      maxWidth: W - 60,
    });
    this.hand = this.add.image(0, 0, 'fx-arrow').setScale(0.4).setDepth(700).setVisible(false);
    this.buildHud();
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onBoardTap(p.x, p.y));
    if (this.net) {
      this.startNet();
      return;
    }
    if (loadSave().matches === 0 && this.s.rollNo === 0)
      this.time.delayedCall(400, () => toast(this, t('goti.tutorial'), 4200));
    this.time.delayedCall(450, () => void this.loop());
  }

  // ───────────────────────── 好友对战（服务端掷骰、判定；这里只播动画、发操作）

  /** 用 ludo:sync 快照建对局状态（create 之前） */
  private initNet(net: Party) {
    // 先把本局已收到的对局消息都拿过来：第一条是快照
    this.offs.push(net.follow((m) => this.onNetMsg(m)));
    const sync = this.netQueue.shift();
    this.netAt.shift();
    if (!sync || sync.t !== 'ludo:sync') {
      this.net = null;
      return;
    }
    this.applySync(sync);
  }

  private applySync(m: PartyMsg) {
    const seats = m.seats as Array<{ color: number; pid: string; name: string; bot: boolean }>;
    this.s = m.state as MatchState;
    this.tokensN = this.s.tokens;
    this.netSeq = m.seq as number;
    this.netRound = m.round as number;
    this.netNames = new Map(seats.map((x) => [x.color, x.name]));
    this.netPids = new Map(seats.map((x) => [x.color, x.pid]));
    this.netBots = new Set(seats.filter((x) => x.bot).map((x) => x.color));
    this.me = seats.find((x) => x.pid === this.net!.me)?.color ?? 0;
    for (const p of this.s.players) p.kind = 'human';
  }

  private onNetMsg(m: PartyMsg) {
    this.netQueue.push(m);
    this.netAt.push(Date.now());
    void this.pump();
  }

  private startNet() {
    const net = this.net!;
    const { width: W, height: H } = this.scale;
    this.offs.push(
      net.on('emote', (m) => {
        const color = [...this.netPids].find(([, pid]) => pid === m.pid)?.[0];
        if (color !== undefined)
          popEmote(this, this.cardX(color), this.cardY(color) - 40, m.e as number);
      }),
      net.on('offline', () => this.status.setText(t('party.reconnecting'))),
      // 服务器没收我这一步（比如开局倒计时还没完）：如果还轮到我，重新让我点
      net.on('error', () => this.time.delayedCall(400, () => this.reprompt())),
    );
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.netGone = true;
      this.offs.forEach((f) => f());
    });
    this.add.existing(emoteBar(this, net, W / 2, H - 92, 64).setDepth(500));
    this.turnBar = this.add.graphics().setDepth(310);
    // 托管中点屏幕任意位置：告诉服务器我回来了
    this.input.on('pointerdown', () => {
      if (!this.netBots.has(this.me) || this.ended) return;
      const now = Date.now();
      if (now - this.backAt < 1000) return;
      this.backAt = now;
      net.send({ t: 'back' });
    });
    this.showAutoBanner(this.netBots.has(this.me));
    const go = () => {
      this.netReady = true;
      void this.pump();
    };
    // 和服务器的开局倒计时一样长（LIMITS.countdownMs），倒计时没完时点骰子服务器不收
    if (this.s.rollNo === 0) countdown(this, 3500, go);
    else go();
  }

  private async pump() {
    if (this.netBusy || !this.netReady) return;
    this.netBusy = true;
    try {
      while (this.netQueue.length && !this.netGone) {
        const m = this.netQueue.shift()!;
        const at = this.netAt.shift() ?? Date.now();
        // 落后了（切到别的窗口/后台回来、网络卡了一下，消息攒了一堆）：不播动画，直接跳到最新局面，
        // 否则逐步补放动画时轮到自己的回合已经超时，点什么都没反应
        const behind = Date.now() - at > LAG_MS || this.netQueue.length >= 3;
        this.tweens.timeScale = 1;
        this.time.timeScale = 1;
        await this.applyNet(m, behind);
      }
    } finally {
      this.tweens.timeScale = 1;
      this.time.timeScale = 1;
      this.netBusy = false;
    }
  }

  private async applyNet(m: PartyMsg, instant = false) {
    switch (m.t) {
      case 'ludo:sync':
        // 重连或再来一局：按新快照重建
        if (m.round !== this.netRound || m.seq !== this.netSeq) this.scene.restart({ party: true });
        return;
      case 'ludo:act': {
        const seq = m.seq as number;
        if (seq <= this.netSeq) return;
        if (seq !== this.netSeq + 1) return this.scene.restart({ party: true });
        this.netSeq = seq;
        this.netAwait = null;
        this.showSelectable([]);
        this.hand.setVisible(false);
        const color = m.color as number;
        if (instant && this.applyInstant(m)) return;
        if (m.a === 'roll') {
          await this.animateRoll(color, () => netRoll(this.s, m.die as number));
          if (color === this.me) this.promptMove();
        } else if (m.a === 'move') {
          await this.play(move(this.s, m.token as number));
        } else {
          if (isForfeit(this.s)) {
            if (color === this.me) toast(this, t('goti.tripleSix'));
            else
              floatText(this, this.cardX(color), this.cardY(color) - 60, '6 6 6 ✕', { size: 32 });
          } else if (color === this.me) {
            const allIn = current(this.s).pos.every((p) => p < 0 || p >= HOME);
            this.status.setText(allIn ? t('goti.needSix') : t('goti.noMove'));
          }
          await this.wait(650);
          await this.play(passTurn(this.s));
        }
        return;
      }
      case 'ludo:turn':
        this.onTurn(m);
        return;
      case 'ludo:seat': {
        const color = m.color as number;
        if (m.bot) this.netBots.add(color);
        else this.netBots.delete(color);
        this.seats.get(color)?.card.setAlpha(m.bot ? 0.6 : 1);
        if (color === this.me) this.showAutoBanner(!!m.bot);
        if (m.bot && color !== this.me)
          toast(this, `${this.netNames.get(color) ?? ''}: ${t('party.auto')}`, 1400);
        return;
      }
      case 'ludo:end':
        this.layout();
        await this.wait(500);
        this.finishNet(m);
        return;
    }
  }

  /** 不播动画，直接改局面、把棋子摆到位 */
  private applyInstant(m: PartyMsg): boolean {
    const color = m.color as number;
    if (m.a === 'roll') {
      const v = netRoll(this.s, m.die as number);
      this.seats.get(color)?.die.setFrame(`die_${v}`).setAngle(0);
    } else {
      const evs = m.a === 'move' ? move(this.s, m.token as number) : passTurn(this.s);
      for (const e of evs) {
        if (e.t === 'shieldEnd') {
          const k = key(e.color, e.token);
          this.bubbles.get(k)?.destroy();
          this.bubbles.delete(k);
        }
      }
      this.refreshDots();
      this.layout(false);
    }
    this.refreshChips();
    return true;
  }

  private showAutoBanner(on: boolean) {
    this.autoBanner?.destroy();
    this.autoBanner = undefined;
    if (!on || this.ended) return;
    const { width: W } = this.scale;
    // 盖在棋盘正中，托管时一眼能看到
    const c = this.add.container(W / 2, this.by + (this.cs * 15) / 2).setDepth(600);
    const tx = label(this, 0, 0, t('party.autoMe'), { size: 28, color: '#FFFFFF', wrap: W - 160 });
    const bg = this.add.graphics();
    const w = Math.min(W - 60, tx.width + 60);
    const h = tx.height + 28;
    bg.fillStyle(0x000000, 0.7).fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    bg.lineStyle(3, 0xffe14d, 1).strokeRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    c.add([bg, tx]);
    this.tweens.add({ targets: c, scale: 1.04, duration: 520, yoyo: true, repeat: -1 });
    this.autoBanner = c;
  }

  /** 服务器拒了我这一步后：如果还轮到我，恢复骰子/选子提示 */
  private reprompt() {
    if (!this.net || this.netBusy || this.ended || this.netAwait) return;
    if (current(this.s).color !== this.me) return;
    if (this.s.phase === 'roll') {
      this.netAwait = 'roll';
      this.status.setText(`${t('party.yourTurn')} ${t('goti.tapDice')}`);
    } else this.promptMove();
  }

  private onTurn(m: PartyMsg) {
    if (this.s.phase === 'over' || this.ended) return;
    const color = m.color as number;
    this.setActive(color);
    // 计时条：在当前玩家卡下面慢慢缩短
    const bar = this.turnBar!;
    bar.clear();
    this.tweens.killTweensOf(bar);
    const left = m.left as number;
    if (left > 2000) {
      const x = this.cardX(color) - 140;
      const y = this.cardY(color) + 40;
      const o = { k: 1 };
      this.tweens.add({
        targets: o,
        k: 0,
        duration: left,
        onUpdate: () => {
          bar.clear();
          bar.fillStyle(0x000000, 0.35).fillRoundedRect(x, y, 280, 8, 4);
          bar
            .fillStyle(o.k < 0.3 ? 0xff6b5b : 0xffe14d, 1)
            .fillRoundedRect(x, y, Math.max(8, 280 * o.k), 8, 4);
        },
      });
    }
    if (color !== this.me) {
      this.status.setText(t('party.theirTurn', { name: this.netNames.get(color) ?? '' }));
      return;
    }
    if (this.s.phase === 'roll') {
      this.netAwait = 'roll';
      this.status.setText(`${t('party.yourTurn')} ${t('goti.tapDice')}`);
      const seat = this.seats.get(this.me)!;
      const mt = seat.card.getWorldTransformMatrix();
      this.hand
        .setPosition(mt.tx + seat.die.x, mt.ty - 70)
        .setVisible(true)
        .setAngle(180);
      this.tweens.add({
        targets: this.hand,
        y: this.hand.y - 16,
        duration: 380,
        yoyo: true,
        repeat: -1,
      });
      Sfx.play('turn');
      vibrate(30);
    } else this.promptMove();
  }

  /** 我掷完骰：亮出能走的子；只有一种走法时自动走 */
  private promptMove() {
    if (this.s.phase !== 'move' || current(this.s).color !== this.me) return;
    const legal = legalMoves(this.s);
    if (!legal.length || isForfeit(this.s)) return; // 服务器会直接跳过
    const distinct = distinctMoves(this.s);
    this.netAwait = 'move';
    this.status.setText(t('goti.pickGoti'));
    this.showSelectable(distinct.length === 1 ? distinct : legal);
    if (distinct.length === 1) {
      const seq = this.netSeq;
      this.time.delayedCall(AUTO_MS, () => {
        if (this.netSeq === seq && this.netAwait === 'move')
          this.netSend({ t: 'move', token: distinct[0]! });
      });
    }
  }

  private netSend(m: PartyMsg) {
    if (!this.net?.send(m)) {
      toast(this, t('party.reconnecting'));
      return;
    }
    this.netAwait = null;
    this.hand.setVisible(false);
    this.tweens.killTweensOf(this.hand);
    this.showSelectable([]);
  }

  private finishNet(m: PartyMsg) {
    if (this.ended) return;
    this.ended = true;
    this.turnBar?.clear();
    this.showAutoBanner(false);
    const net = this.net!;
    const { width: W, height: H } = this.scale;
    const rows = m.results as Array<{
      pid: string;
      name: string;
      place: number;
      color: number;
      score: number;
    }>;
    const mine = rows.find((r) => r.pid === net.me);
    const won = mine?.place === 1;
    if (won) {
      Sfx.play('win');
      confetti(this, 120);
    } else Sfx.play('lose', { volume: 0.7 });
    dim(this, 0.6).setDepth(800);
    const ph = 380 + rows.length * 86;
    const panel = this.add.container(W / 2, H / 2 - 30).setDepth(801);
    const bg = makePanel(this, 620, ph);
    panel.add(bg);
    // 右上角留给大厅的活动金蛋
    reportPanelCorner(this, bg, () => ({ x: 620 / 2 - 24, y: -ph / 2 + 24, size: 84 }));
    let y = -ph / 2 + 70;
    if (won) panel.add(this.add.image(0, y - 70, ATLAS, 'crown').setScale(1.1));
    panel.add(
      label(this, 0, y, won ? t('goti.win') : t('goti.wonBy', { name: rows[0]?.name ?? '' }), {
        size: 46,
        color: INK,
        stroke: false,
        maxWidth: 540,
      }),
    );
    y += 80;
    for (const r of rows) {
      const row = this.add.container(0, y);
      const bg = this.add.graphics();
      bg.fillStyle(COLOR_HEX[r.color]!, r.pid === net.me ? 0.35 : 0.15).fillRoundedRect(
        -270,
        -36,
        540,
        72,
        20,
      );
      row.add(bg);
      row.add(label(this, -232, 0, t(`goti.p${r.place}`), { size: 28, color: INK, stroke: false }));
      row.add(this.add.image(-160, 0, ATLAS, `goti_${r.color}`).setScale(0.5));
      row.add(
        label(this, -110, 0, r.name, {
          size: 30,
          color: INK,
          stroke: false,
          align: 'left',
          maxWidth: 210,
        }).setOrigin(0, 0.5),
      );
      for (let i = 0; i < this.s.tokens; i++)
        row.add(
          this.add
            .image(130 + i * 34, 0, ATLAS, `goti_${r.color}`)
            .setScale(0.36)
            .setAlpha(i < r.score ? 1 : 0.25),
        );
      panel.add(row);
      y += 86;
    }
    const by = ph / 2 - 160;
    panel.add(
      net.isHost
        ? makeButton(this, 0, by, t('party.rematch'), () => net.send({ t: 'start' }), {
            width: 420,
            height: 92,
            fontSize: 34,
          })
        : label(this, 0, by, t('party.waitRematch'), {
            size: 26,
            color: '#5a6690',
            stroke: false,
            wrap: 540,
          }),
    );
    panel.add(
      makeButton(
        this,
        -150,
        by + 96,
        t('party.share'),
        () =>
          Sdk.share({
            kind: 'score',
            score: mine?.place ?? 0,
            detail: t('party.shareDetail', { place: mine?.place ?? '-', n: rows.length }),
          }),
        { width: 260, height: 84, fontSize: 28, style: 'secondary' },
      ),
    );
    panel.add(
      makeButton(this, 150, by + 96, t('party.room'), () => goto(this, 'Party', { back: true }), {
        width: 260,
        height: 84,
        fontSize: 26,
        style: 'plain',
      }),
    );
    popIn(this, panel);
  }

  private confirmLeave() {
    const { width: W, height: H } = this.scale;
    const shade = dim(this, 0.55).setDepth(900);
    const panel = this.add.container(W / 2, H / 2).setDepth(901);
    panel.add(makePanel(this, 560, 360));
    panel.add(
      label(this, 0, -90, t('party.leaveAskLudo'), {
        size: 34,
        color: INK,
        stroke: false,
        wrap: 480,
      }),
    );
    panel.add(
      makeButton(
        this,
        -130,
        80,
        t('party.leave'),
        () => {
          this.net?.leave();
          goto(this, 'Menu');
        },
        { width: 230, height: 88, style: 'plain' },
      ),
    );
    panel.add(
      makeButton(
        this,
        130,
        80,
        t('common.back'),
        () => {
          shade.destroy();
          panel.destroy();
        },
        { width: 230, height: 88 },
      ),
    );
    popIn(this, panel);
  }

  // ───────────────────────── 坐标与布局

  private tokScale() {
    return (this.cs * 1.32) / 88;
  }

  /** 棋盘坐标按“我”的颜色转过来（单机不转） */
  private cell(color: number, progress: number, token?: number): Pt {
    let p = cellOf(color, progress, token);
    for (let k = 0; k < this.me; k++) p = { x: p.y, y: 15 - p.x };
    return p;
  }

  private px(p: Pt) {
    return { x: this.bx + p.x * this.cs, y: this.by + p.y * this.cs };
  }

  /** 按格子分组，同格的子扇开并缩小。 */
  private layout(animate = true) {
    const groups = new Map<string, { color: number; token: number; pt: Pt }[]>();
    for (const p of this.s.players)
      p.pos.forEach((pr, i) => {
        const pt = this.cell(p.color, pr, i);
        const k =
          pr < 0 || pr >= HOME ? `${p.color}:${i}:${pr}` : `${pt.x.toFixed(2)},${pt.y.toFixed(2)}`;
        const arr = groups.get(k) ?? [];
        arr.push({ color: p.color, token: i, pt });
        groups.set(k, arr);
      });
    for (const arr of groups.values()) {
      const offs = stackOffsets(arr.length);
      const sc =
        this.tokScale() * (arr.length > 1 ? 0.72 : 1) * (this.posOf(arr[0]!) >= HOME ? 0.62 : 1);
      arr.forEach((it, i) => {
        const img = this.gotis.get(key(it.color, it.token))!;
        const o = offs[i]!;
        const { x, y } = this.px({ x: it.pt.x + o.x, y: it.pt.y + o.y + 0.28 });
        img.setDepth(100 + y / 10);
        const bub = this.bubbles.get(key(it.color, it.token));
        if (animate) {
          this.tweens.add({ targets: img, x, y, scale: sc, duration: 160, ease: 'Quad.Out' });
          if (bub) this.tweens.add({ targets: bub, x, y: y - this.cs * 0.42, duration: 160 });
        } else {
          img.setPosition(x, y).setScale(sc);
          bub?.setPosition(x, y - this.cs * 0.42);
        }
        bub?.setDepth(img.depth + 0.5);
      });
    }
  }

  private posOf(r: { color: number; token: number }) {
    return playerOf(this.s, r.color).pos[r.token]!;
  }

  // ───────────────────────── 玩家卡 / HUD

  private buildSeats() {
    const { width: W } = this.scale;
    const B = this.cs * 15;
    let ri = Math.floor(Math.random() * RIVALS.length);
    // 颜色 → 角落：1 左上、2 右上、0 左下、3 右下
    const corner = (color: number) => {
      const c = (color - this.me + 4) % 4;
      return { left: c === 0 || c === 1, top: c === 1 || c === 2 };
    };
    for (const p of this.s.players) {
      const { left, top } = corner(p.color);
      const human = p.color === this.me;
      const rv = RIVALS[ri++ % RIVALS.length]!;
      const name = this.net
        ? (this.netNames.get(p.color) ?? rv.name)
        : human
          ? t('goti.you')
          : rv.name;
      const cx = left ? 180 : W - 180;
      const cy = top ? this.by - 80 : this.by + B + 72;
      const card = this.add.container(cx, cy).setDepth(300);
      const glow = this.add.graphics();
      card.add(glow);
      const bg = this.add.graphics();
      bg.fillStyle(0x1d2b53, 0.78).fillRoundedRect(-160, -54, 320, 108, 26);
      bg.lineStyle(5, COLOR_HEX[p.color]!, 1).strokeRoundedRect(-160, -54, 320, 108, 26);
      card.add(bg);
      const avX = left ? -110 : 110;
      const dieX = left ? 108 : -108;
      const av = this.add.image(avX, 0, ATLAS, human ? HUMAN_AV : rv.av).setScale(0.74);
      card.add(av);
      const nameX = left ? -50 : 50;
      card.add(
        label(this, nameX, -18, human && !this.net ? t('goti.you') : name, {
          size: 28,
          color: '#FFFFFF',
          align: left ? 'left' : 'right',
          maxWidth: 110,
        }).setOrigin(left ? 0 : 1, 0.5),
      );
      const dots: Phaser.GameObjects.Image[] = [];
      for (let i = 0; i < this.s.tokens; i++) {
        const d = this.add
          .image(nameX + (left ? 1 : -1) * (12 + i * 26), 22, ATLAS, `goti_${p.color}`)
          .setScale(0.3)
          .setAlpha(0.3);
        dots.push(d);
        card.add(d);
      }
      const die = this.add
        .image(dieX, 0, ATLAS, 'die_1')
        .setScale(human ? 0.82 : 0.6)
        .setAlpha(0.35);
      card.add(die);
      if (human) {
        die.setInteractive({ useHandCursor: true });
        die.on('pointerdown', () => this.tapDie());
        av.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.tapDie());
      }
      if (this.net && this.netBots.has(p.color)) card.setAlpha(0.6);
      this.seats.set(p.color, {
        color: p.color,
        name: human && !this.net ? t('goti.you') : name,
        av: rv.av,
        card,
        glow,
        die,
        dots,
      });
    }
    this.refreshDots();
    if (this.s.die !== null)
      this.seats.get(current(this.s).color)!.die.setFrame(`die_${this.s.die}`);
  }

  private refreshDots() {
    for (const p of this.s.players) {
      const seat = this.seats.get(p.color)!;
      p.pos.forEach((pr, i) => seat.dots[i]?.setAlpha(pr >= HOME ? 1 : 0.3));
    }
  }

  private setActive(color: number) {
    for (const seat of this.seats.values()) {
      const on = seat.color === color;
      seat.glow.clear();
      this.tweens.killTweensOf(seat.card);
      seat.card.setScale(1);
      seat.die.setAlpha(on ? 1 : 0.35);
      if (on) {
        seat.glow.fillStyle(COLOR_HEX[color]!, 0.45).fillRoundedRect(-172, -66, 344, 132, 32);
        this.tweens.add({
          targets: seat.card,
          scale: 1.05,
          duration: 380,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.InOut',
        });
      }
    }
  }

  private buildHud() {
    const { width: W, height: H } = this.scale;
    if (this.net) {
      // 好友对战不能暂停；不用 Sun 道具（公平）
      iconButton(this, 56, 58, 'btn_home', () => this.confirmLeave(), 72).setDepth(500);
      return;
    }
    const open = bindPause(this, { home: 'Menu' });
    iconButton(this, 56, 58, 'btn_pause', open, 72).setDepth(500);
    sunPill(this, W - 236, 58).setDepth(500);
    if (!sdkReady()) return;
    const y = H - 100;
    this.rerollChip = itemChip(
      this,
      W / 2 - 90,
      y,
      'reroll',
      undefined,
      () => this.onReroll(),
      96,
    ).setDepth(500);
    this.shieldChip = itemChip(
      this,
      W / 2 + 90,
      y,
      'shield',
      undefined,
      () => this.onShieldChip(),
      96,
    ).setDepth(500);
    this.refreshChips();
  }

  private refreshChips() {
    const mine = current(this.s).kind === 'human' && !this.busy && !this.ended;
    this.rerollChip?.setEnabled(mine && this.waitChoice !== null && this.rerolls < MAX_REROLL);
    this.shieldChip?.setEnabled(
      mine && (this.waitRoll !== null || this.waitChoice !== null) && this.shields < MAX_SHIELD,
    );
  }

  // ───────────────────────── 回合循环

  private async loop() {
    while (!this.ended && this.s.phase !== 'over') {
      const cur = current(this.s);
      this.setActive(cur.color);
      if (cur.kind === 'human') await this.humanTurn();
      else await this.aiTurn();
      this.persist();
    }
  }

  private persist() {
    if (this.net) return;
    const save = loadSave();
    save.resume = this.s.phase === 'over' ? null : this.s;
    saveJSON(SAVE_KEY, save);
  }

  private async humanTurn() {
    if (this.s.phase === 'roll') {
      this.status.setText(t('goti.tapDice'));
      const seat = this.seats.get(this.me)!;
      const m = seat.card.getWorldTransformMatrix();
      this.hand
        .setPosition(m.tx + seat.die.x, m.ty - 70)
        .setVisible(true)
        .setAngle(180);
      this.tweens.add({
        targets: this.hand,
        y: this.hand.y - 16,
        duration: 380,
        yoyo: true,
        repeat: -1,
      });
      Sfx.play('turn');
      await new Promise<void>((res) => {
        this.waitRoll = res;
        this.refreshChips();
      });
      this.waitRoll = null;
      this.tweens.killTweensOf(this.hand);
      this.hand.setVisible(false);
      await this.animateRoll(this.me, () => roll(this.s));
    }
    for (;;) {
      if (isForfeit(this.s)) {
        this.status.setText(t('goti.tripleSix'));
        toast(this, t('goti.tripleSix'));
        await this.wait(900);
        await this.play(passTurn(this.s));
        return;
      }
      const legal = legalMoves(this.s);
      const distinct = distinctMoves(this.s);
      if (legal.length === 0) {
        const allIn = current(this.s).pos.every((p) => p < 0 || p >= HOME);
        this.status.setText(allIn ? t('goti.needSix') : t('goti.noMove'));
      } else this.status.setText(t('goti.pickGoti'));
      this.showSelectable(legal.length === 0 ? [] : distinct.length === 1 ? distinct : legal);
      const canReroll = sdkReady() && this.rerolls < MAX_REROLL;
      const c = await new Promise<Choice>((res) => {
        this.waitChoice = res;
        this.refreshChips();
        if (legal.length === 0)
          this.time.delayedCall(canReroll ? 1500 : 800, () => res({ k: 'auto' }));
        else if (distinct.length === 1) this.time.delayedCall(AUTO_MS, () => res({ k: 'auto' }));
        if (canReroll && this.rerollChip)
          this.tweens.add({
            targets: this.rerollChip,
            scale: 1.08,
            duration: 260,
            yoyo: true,
            repeat: 1,
          });
      });
      this.waitChoice = null;
      this.shieldMode = false;
      this.showSelectable([]);
      if (c.k === 'reroll') {
        const r = await this.buy('reroll');
        if (r) {
          this.rerolls++;
          await this.animateRoll(this.me, () => roll(this.s));
        }
        continue;
      }
      if (legal.length === 0) {
        await this.play(passTurn(this.s));
        return;
      }
      const token = c.k === 'move' ? c.token : distinct[0]!;
      await this.play(move(this.s, token));
      return;
    }
  }

  private async aiTurn() {
    this.status.setText('');
    const cur = current(this.s);
    await this.wait(380);
    if (this.s.phase === 'roll') await this.animateRoll(cur.color, () => roll(this.s));
    if (isForfeit(this.s) || legalMoves(this.s).length === 0) {
      if (isForfeit(this.s))
        floatText(this, this.cardX(cur.color), this.cardY(cur.color) - 60, '6 6 6 ✕', { size: 32 });
      await this.wait(500);
      await this.play(passTurn(this.s));
      return;
    }
    await this.wait(280);
    const token = chooseMove(this.s, cur.level ?? 'normal');
    await this.play(move(this.s, token));
    // 吃了人类的子：在对手下一次掷骰之前问要不要复活
    await this.offerRevive();
  }

  private async offerRevive() {
    const lost = revivable(this.s, this.me);
    if (!lost.length || this.ended || !sdkReady() || this.revives >= MAX_REVIVE) return;
    const c = lost[lost.length - 1]!;
    await new Promise<void>((res) => {
      showRevive(this, {
        title: t('goti.reviveTitle'),
        body: t('goti.reviveBody'),
        level: this.revives + 1,
        onRevive: () => {
          this.revives++;
          if (revive(this.s, c.color, c.token, c.progress)) {
            Sfx.play('shield');
            const img = this.gotis.get(key(c.color, c.token))!;
            const p = this.px(this.cell(c.color, c.progress));
            burst(
              this,
              p.x,
              p.y,
              'fx-star',
              16,
              { tint: 0xffe14d, speed: { min: 80, max: 260 } },
              800,
            );
            this.tweens.add({ targets: img, x: p.x, y: p.y, duration: 420, ease: 'Back.Out' });
            this.time.delayedCall(440, () => this.layout());
            this.refreshDots();
            this.persist();
          }
          res();
        },
        onGiveUp: res,
      });
    });
  }

  // ───────────────────────── 输入

  private tapDie() {
    if (this.net) {
      if (this.netAwait === 'roll' && current(this.s).color === this.me)
        this.netSend({ t: 'roll' });
      return;
    }
    if (this.waitRoll && !this.busy) this.waitRoll();
  }

  private onBoardTap(x: number, y: number) {
    if (this.net) {
      if (this.netAwait !== 'move' || this.ended) return;
      const t = this.nearestSelectable(x, y);
      if (t >= 0) this.netSend({ t: 'move', token: t });
      return;
    }
    if (this.busy || this.ended) return;
    if (!this.waitChoice && !(this.shieldMode && this.waitRoll)) return;
    const human = playerOf(this.s, this.me);
    const cand = this.shieldMode
      ? human.pos
          .map((p, i) => (p >= 0 && p <= LAST_TRACK && human.shield[i] === 0 ? i : -1))
          .filter((i) => i >= 0)
      : this.selectable;
    let best = -1;
    let bd = this.cs * 0.95;
    for (const i of cand) {
      const img = this.gotis.get(key(this.me, i))!;
      const d = Phaser.Math.Distance.Between(x, y, img.x, img.y - this.cs * 0.35);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    if (best < 0) return;
    if (this.shieldMode) void this.useShield(best);
    else this.waitChoice?.({ k: 'move', token: best });
  }

  private nearestSelectable(x: number, y: number) {
    let best = -1;
    let bd = this.cs * 0.95;
    for (const i of this.selectable) {
      const img = this.gotis.get(key(this.me, i))!;
      const d = Phaser.Math.Distance.Between(x, y, img.x, img.y - this.cs * 0.35);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }

  private showSelectable(tokens: number[]) {
    this.rings.forEach((r) => r.destroy());
    this.rings = [];
    this.selectable = tokens;
    for (const i of tokens) {
      const img = this.gotis.get(key(this.me, i))!;
      const r = this.add
        .image(img.x, img.y - this.cs * 0.1, ATLAS, 'sel_ring')
        .setScale((this.cs * 1.1) / 96)
        .setDepth(img.depth - 0.5);
      this.tweens.add({ targets: r, angle: 360, duration: 2400, repeat: -1 });
      this.tweens.add({
        targets: img,
        y: img.y - 8,
        duration: 300,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
      this.rings.push(r);
    }
    if (!tokens.length) for (const img of this.gotis.values()) this.tweens.killTweensOf(img);
    if (!tokens.length) this.layout(false);
  }

  private onReroll() {
    if (this.waitChoice && !this.busy) this.waitChoice({ k: 'reroll' });
  }

  private onShieldChip() {
    if (this.busy) return;
    if (this.shieldMode) {
      this.shieldMode = false;
      this.status.setText(this.waitRoll ? t('goti.tapDice') : t('goti.pickGoti'));
      return;
    }
    const human = playerOf(this.s, this.me);
    const any = human.pos.some((p, i) => p >= 0 && p <= LAST_TRACK && human.shield[i] === 0);
    if (!any) {
      toast(this, t('goti.shieldNone'));
      return;
    }
    this.shieldMode = true;
    this.status.setText(t('goti.shieldPick'));
    toast(this, t('goti.shieldPick'), 1600);
  }

  private async useShield(token: number) {
    this.shieldMode = false;
    const ok = await this.buy('shield');
    if (ok && applyShield(this.s, this.me, token)) {
      this.shields++;
      Sfx.play('shield');
      this.addBubble(this.me, token);
      this.layout(false);
      const img = this.gotis.get(key(this.me, token))!;
      floatText(this, img.x, img.y - 40, t('goti.shielded'), { size: 28, color: '#7FD1F2' });
      this.persist();
    }
    this.status.setText(this.waitRoll ? t('goti.tapDice') : t('goti.pickGoti'));
    this.refreshChips();
  }

  private addBubble(color: number, token: number) {
    const k = key(color, token);
    if (this.bubbles.has(k)) return;
    const b = this.add.image(0, 0, ATLAS, 'shield_bub').setScale((this.cs * 1.3) / 100);
    this.tweens.add({ targets: b, alpha: 0.6, duration: 700, yoyo: true, repeat: -1 });
    this.bubbles.set(k, b);
  }

  private async buy(item: 'reroll' | 'shield'): Promise<boolean> {
    this.busy = true;
    this.refreshChips();
    const r = await spend(item);
    this.busy = false;
    if (r === 'ok') Sfx.play('sun_spend');
    else if (r === 'error') toast(this, spendError());
    this.refreshChips();
    return r === 'ok';
  }

  // ───────────────────────── 动画

  private wait(ms: number) {
    return new Promise<void>((res) => this.time.delayedCall(ms, res));
  }

  private tween(cfg: Phaser.Types.Tweens.TweenBuilderConfig) {
    return new Promise<void>((res) => this.tweens.add({ ...cfg, onComplete: () => res() }));
  }

  private cardX(color: number) {
    return this.seats.get(color)!.card.x;
  }
  private cardY(color: number) {
    return this.seats.get(color)!.card.y;
  }

  /** 骰子在玩家卡上翻滚，结束时显示 doRoll() 的点数。 */
  private async animateRoll(color: number, doRoll: () => number) {
    this.busy = true;
    this.refreshChips();
    const seat = this.seats.get(color)!;
    const die = seat.die;
    const base = color === this.me ? 0.82 : 0.6;
    Sfx.play('roll');
    const v = doRoll();
    for (let i = 0; i < 6; i++) {
      die.setFrame(`die_spin_${i % 3}`).setAngle(Phaser.Math.Between(-40, 40));
      die.setScale(base * (1.1 + (i % 2) * 0.1));
      await this.wait(55);
    }
    die.setFrame(`die_${v}`).setAngle(0);
    await this.tween({
      targets: die,
      scale: { from: base * 1.35, to: base },
      duration: 220,
      ease: 'Back.Out',
    });
    if (v === 6) Sfx.play('six', { volume: 0.6 });
    this.busy = false;
    return v;
  }

  private async hop(img: Phaser.GameObjects.Image, to: Pt, lift: number, ms: number) {
    const from = { x: img.x, y: img.y };
    const dst = this.px({ x: to.x, y: to.y + 0.28 });
    const sc = this.tokScale();
    img.setDepth(400);
    const o = { t: 0 };
    await this.tween({
      targets: o,
      t: 1,
      duration: ms,
      onUpdate: () => {
        img.x = Phaser.Math.Linear(from.x, dst.x, o.t);
        img.y = Phaser.Math.Linear(from.y, dst.y, o.t) - Math.sin(o.t * Math.PI) * lift;
        img.setScale(sc * (1 + Math.sin(o.t * Math.PI) * 0.15));
      },
    });
    const bub = this.bubbles.get([...this.gotis.entries()].find(([, v]) => v === img)![0]);
    bub?.setPosition(img.x, img.y - this.cs * 0.42);
  }

  /** 按顺序播 move/passTurn 返回的事件。 */
  private async play(evs: GameEvent[]) {
    this.busy = true;
    this.refreshChips();
    for (const e of evs) {
      switch (e.t) {
        case 'move': {
          const img = this.gotis.get(key(e.color, e.token))!;
          if (e.exit) {
            Sfx.play('exit');
            await this.hop(img, this.cell(e.color, 0), this.cs * 1.4, 300);
          } else
            for (const p of e.path) {
              await this.hop(img, this.cell(e.color, p, e.token), this.cs * 0.5, HOP_MS);
              Sfx.play('hop', { rate: 0.9 + Math.random() * 0.2 });
            }
          if (e.to <= LAST_TRACK && isSafe(e.color, e.to) && e.color === this.me)
            floatText(this, img.x, img.y - 50, t('goti.safe'), {
              size: 24,
              color: '#FFE14D',
              rise: 50,
            });
          break;
        }
        case 'capture': {
          const vic = this.gotis.get(key(e.victim, e.victimToken))!;
          Sfx.play('capture');
          vibrate(60);
          this.cameras.main.shake(140, 0.006);
          const sk = this.add
            .image(vic.x, vic.y - 20, ATLAS, 'skull')
            .setDepth(800)
            .setScale(0.3);
          this.tweens.add({
            targets: sk,
            scale: 1.3,
            alpha: 0,
            duration: 500,
            onComplete: () => sk.destroy(),
          });
          burst(
            this,
            vic.x,
            vic.y - 20,
            'fx-star',
            18,
            { tint: COLOR_HEX[e.victim], speed: { min: 120, max: 380 } },
            800,
          );
          const home = this.px({
            ...this.cell(e.victim, -1, e.victimToken),
            y: this.cell(e.victim, -1, e.victimToken).y + 0.28,
          });
          vic.setDepth(450);
          await this.tween({
            targets: vic,
            x: home.x,
            y: home.y,
            angle: 720,
            duration: 520,
            ease: 'Cubic.Out',
          });
          vic.setAngle(0);
          if (e.victim === this.me) {
            Sfx.play('captured');
            toast(this, t('goti.captured', { name: this.seats.get(e.color)!.name }), 1500);
          } else if (e.color === this.me)
            floatText(this, home.x, home.y - 50, '+40', { size: 36, color: '#FFE14D' });
          break;
        }
        case 'jodi':
          if (e.color === this.me && !this.seenJodi) {
            this.seenJodi = true;
            toast(this, t('goti.jodi'), 1600);
          }
          Sfx.play('block', { volume: 0.5 });
          break;
        case 'home': {
          const img = this.gotis.get(key(e.color, e.token))!;
          this.layout();
          Sfx.play('home');
          const c = this.px({ x: 7.5, y: 7.5 });
          burst(
            this,
            c.x,
            c.y,
            'fx-star',
            22,
            { tint: COLOR_HEX[e.color], speed: { min: 100, max: 360 } },
            800,
          );
          if (e.color === this.me)
            floatText(this, c.x, c.y - 40, '+100', { size: 40, color: '#FFE14D' });
          void img;
          this.refreshDots();
          break;
        }
        case 'tripleSix':
          Sfx.play('block');
          break;
        case 'shieldEnd': {
          const k = key(e.color, e.token);
          this.bubbles.get(k)?.destroy();
          this.bubbles.delete(k);
          break;
        }
        case 'extra': {
          const msg =
            e.why === 'six'
              ? 'goti.extraSix'
              : e.why === 'capture'
                ? 'goti.extraCapture'
                : 'goti.extraHome';
          if (e.color === this.me) this.status.setText(t(msg));
          floatText(this, this.cardX(e.color), this.cardY(e.color) - 70, t(msg), {
            size: 26,
            color: COLOR_CSS[e.color],
            rise: 40,
          });
          break;
        }
        case 'pass':
          break;
        case 'win':
          this.layout();
          // 好友对战由服务器的 ludo:end 出结算（不写单机段位存档）
          if (this.net) break;
          await this.wait(600);
          this.finish();
          break;
      }
    }
    this.layout();
    this.busy = false;
    this.refreshChips();
  }

  // ───────────────────────── 结算

  private finish() {
    if (this.ended) return;
    this.ended = true;
    const { width: W, height: H } = this.scale;
    const r = resultOf(this.s, this.me);
    const sum = applyResult(loadSave(), r, true);
    saveJSON(SAVE_KEY, sum.save);
    const level = sum.rankAfter.id + 1;
    SunSDK.reportProgress({ level, score: sum.score });
    SunSDK.gameOver({ level, score: sum.score });
    if (r.won) {
      Sfx.play('win');
      confetti(this, 120);
    } else Sfx.play('lose', { volume: 0.7 });

    dim(this, 0.6).setDepth(800);
    const panel = this.add.container(W / 2, H / 2).setDepth(801);
    const ph = 360 + this.s.players.length * 86;
    const bg = makePanel(this, 620, ph);
    panel.add(bg);
    // 右上角留给大厅的活动金蛋
    reportPanelCorner(this, bg, () => ({ x: 620 / 2 - 24, y: -ph / 2 + 24, size: 84 }));
    let y = -ph / 2 + 70;
    if (r.won) panel.add(this.add.image(0, y - 70, ATLAS, 'crown').setScale(1.1));
    panel.add(
      label(
        this,
        0,
        y,
        r.won ? t('goti.win') : t('goti.wonBy', { name: this.seats.get(this.s.winner!)!.name }),
        {
          size: 48,
          color: INK,
          stroke: false,
          maxWidth: 540,
        },
      ),
    );
    y += 80;
    for (const pl of placements(this.s)) {
      const seat = this.seats.get(pl.color)!;
      const row = this.add.container(0, y);
      const bg = this.add.graphics();
      bg.fillStyle(COLOR_HEX[pl.color]!, pl.color === this.me ? 0.35 : 0.15).fillRoundedRect(
        -270,
        -36,
        540,
        72,
        20,
      );
      row.add(bg);
      row.add(
        label(this, -232, 0, t(`goti.p${pl.place}`), { size: 28, color: INK, stroke: false }),
      );
      row.add(
        this.add.image(-160, 0, ATLAS, pl.color === this.me ? HUMAN_AV : seat.av).setScale(0.5),
      );
      row.add(
        label(this, -110, 0, seat.name, {
          size: 30,
          color: INK,
          stroke: false,
          align: 'left',
        }).setOrigin(0, 0.5),
      );
      for (let i = 0; i < this.s.tokens; i++)
        row.add(
          this.add
            .image(110 + i * 34, 0, ATLAS, `goti_${pl.color}`)
            .setScale(0.36)
            .setAlpha(i < pl.home ? 1 : 0.25),
        );
      panel.add(row);
      y += 86;
    }
    y += 10;
    const tro = sum.trophyDelta;
    panel.add(this.add.image(-150, y, ATLAS, 'trophy').setScale(0.55));
    panel.add(
      label(
        this,
        -110,
        y,
        tro >= 0 ? t('goti.trophyUp', { n: num(tro) }) : t('goti.trophyDown', { n: num(tro) }),
        {
          size: 32,
          color: tro >= 0 ? '#2FAE66' : '#E8423F',
          stroke: false,
          align: 'left',
        },
      ).setOrigin(0, 0.5),
    );
    panel.add(
      label(this, 170, y, `${t('common.score')}: ${num(sum.score)}`, {
        size: 28,
        color: INK,
        stroke: false,
      }),
    );
    y += 56;
    if (sum.promoted)
      panel.add(
        label(this, 0, y, t('goti.promoted', { rank: sum.rankAfter.name }), {
          size: 32,
          color: '#E0A82E',
        }),
      );
    const by = ph / 2 - 70;
    panel.add(
      makeButton(
        this,
        -140,
        by,
        t('common.playAgain'),
        () => goto(this, 'Game', { tokens: this.tokensN }),
        {
          width: 270,
          height: 92,
          fontSize: 32,
        },
      ),
    );
    panel.add(
      makeButton(this, 140, by, t('common.home'), () => goto(this, 'Menu'), {
        width: 250,
        height: 92,
        style: 'secondary',
        fontSize: 32,
      }),
    );
    popIn(this, panel);
  }
}

const INK_N = 0x1d2b53;

/** 好友对战：骰子点数由服务器给（随机数不下发，防止预测），其余跟 roll() 一样记账。 */
function netRoll(s: MatchState, die: number): number {
  if (s.phase === 'roll') s.lastCaptures = [];
  s.die = die;
  s.phase = 'move';
  s.rollNo++;
  current(s).rolls++;
  return die;
}
function key(color: number, token: number) {
  return `${color}:${token}`;
}
