/**
 * 好友对战（Race）：同一个种子、同一块棋盘和同一串订单，限时比交付得分。
 * 每一步（拖动 / 点生成器 / 交单 / 丢弃）发给服务器重放校验（{t:'place', n, mv}），分数以服务器为准。
 * 没有房间时（?duel=practice 或开发环境）是和机器人 Chintu 的练习赛。对战不用 Sun 道具。
 */
import Phaser from 'phaser';
import { Sfx } from '../../../_kit/src/audio';
import { CREAM, GOLD, INK, confetti, fadeIn, floatText, goto } from '../../../_kit/src/fx';
import { comboBanner, punch, vignette } from '../../../_kit/src/fx2';
import { num, t } from '../../../_kit/src/i18n';
import { getParty, type Party, type PartyMsg } from '../../../_kit/src/party';
import { avatar, countdown, emoteBar, memberColor, popEmote } from '../../../_kit/src/partyui';
import { SunSDK, payEntry } from '../../../_kit/src/sdk';
import { dim, iconButton, label, makeButton, makePanel, popIn, toast } from '../../../_kit/src/ui';
import { raceBotMove } from '../logic/bot';
import { isResource } from '../logic/items';
import { matchOrder } from '../logic/orders';
import { RACE_CHARGES, RACE_COOLDOWN_STEPS, RACE_MOVE, RaceGame, racePoints } from '../logic/race';
import { ATLAS, GOLD_N, itemName, roundButton } from './art';
import { LAYOUT } from './assets';
import { BoardView, type BoardViewEvent } from './boardview';
import { OrderView } from './orderview';

interface RaceStart {
  seed: number;
  round: number;
  startIn: number;
  endIn: number;
  moves: number[][] | null;
  scores: Array<{ pid: string; score: number; over: boolean }>;
}

interface Chip {
  c: Phaser.GameObjects.Container;
  score: Phaser.GameObjects.Text;
  pid: string;
}

const PRACTICE_MS = 120_000;

export class DuelScene extends Phaser.Scene {
  private race!: RaceGame;
  private view!: BoardView;
  private orders!: OrderView;
  private party: Party | null = null;
  private moves: number[][] = [];
  private sent = 0;
  private seed = 1;
  private round = 0;
  private endAt = 0;
  private live = false;
  private ended = false;
  private scoreTx!: Phaser.GameObjects.Text;
  private shown = 0;
  private timer!: Phaser.GameObjects.Text;
  private chips: Chip[] = [];
  private bot: RaceGame | null = null;
  private sell!: ReturnType<typeof roundButton>;
  private built = false;

  constructor() {
    super('Duel');
  }

  init(data: { party?: boolean } = {}) {
    this.party = data.party ? getParty() : null;
    this.moves = [];
    this.sent = 0;
    this.chips = [];
    this.live = false;
    this.ended = false;
    this.bot = null;
    this.shown = 0;
    this.built = false;
  }

  create() {
    if (!this.party) payEntry(this);
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    Sfx.music('music', 0.3);
    if (H > 1280) {
      const fill = this.add.graphics();
      fill
        .fillGradientStyle(0xe48b47, 0xe48b47, 0xa84a2c, 0xa84a2c, 1)
        .fillRect(0, 1270, W, H - 1270);
    }
    this.add
      .image(W / 2, 0, 'bg_board')
      .setOrigin(0.5, 0)
      .setScale(W / 720);
    vignette(this, { strength: 0.22, depth: 5 });
    // 顶部：离开 + 计时 + 我的分数
    iconButton(this, 48, 46, 'btn_home', () => this.confirmLeave(), 70).setDepth(710);
    const tbg = this.add.graphics().setDepth(700);
    tbg.fillStyle(0x1d2b53, 0.85).fillRoundedRect(96, 22, 150, 50, 25);
    this.timer = label(this, 171, 46, '2:00', { size: 30, color: '#FFFFFF' }).setDepth(701);
    const sbg = this.add.graphics().setDepth(700);
    sbg.fillStyle(0x1d2b53, 0.85).fillRoundedRect(W - 236, 22, 220, 50, 25);
    sbg.fillStyle(0x4a0f26, 1).fillRoundedRect(W - 233, 25, 214, 44, 22);
    this.add
      .image(W - 210, 46, ATLAS, 'ic_star')
      .setScale(0.55)
      .setDepth(701);
    this.scoreTx = label(this, W - 116, 46, '0', { size: 32, color: '#FFE27A' }).setDepth(701);
    if (this.party) this.follow();
    else this.practice();
  }

  // ───────── 开局 ─────────

  private build(seed: number) {
    this.seed = seed;
    this.race = new RaceGame(seed);
    if (this.built) return;
    this.built = true;
    const W = this.scale.width;
    const [sx, sy, sw, sh] = LAYOUT.board.stage;
    const k = W / 720;
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    this.view = new BoardView(
      this,
      {
        get board() {
          return self.race.board;
        },
        gen: (cell) => {
          const info = this.race.genInfo(cell);
          if (!info) return null;
          return {
            charges: info.charges,
            max: RACE_CHARGES,
            cooling: info.stepsLeft > 0,
            frac: info.stepsLeft / RACE_COOLDOWN_STEPS,
            text: `${info.stepsLeft}`,
          };
        },
        needed: () => {
          const out = new Map<number, number>();
          this.race.orders.forEach((o, s) => {
            const cells = this.race.board.cells.map((c, i) => (out.has(i) ? null : c));
            matchOrder(o, cells).forEach((c) => c >= 0 && out.set(c, s));
          });
          return out;
        },
      },
      { x: sx * k + 38, y: sy * k + 46, w: sw * k - 76, h: sh * k - 92 },
      {
        onTap: (cell) => this.onTap(cell),
        onDrag: (a, b) =>
          this.step([RACE_MOVE.DRAG, a, b]) ? (this.race.lastEvents as never) : null,
        pos: (what, slot) => (what === 'order' ? this.orders.pos(slot ?? 0) : null),
        onMerged: () => {
          const n = this.view.comboCount + 1;
          if (n >= 3)
            comboBanner(this, n, {
              label: t('shaadi.combo'),
              y: this.view.bounds.y + 120,
              depth: 905,
            });
          this.orders.refresh();
        },
      },
    );
    this.view.enabled = false;
    this.orders = new OrderView(
      this,
      {
        orders: () => this.race.orders,
        status: (slot) => {
          const o = this.race.orders[slot];
          if (!o) return null;
          const cells = matchOrder(o, this.race.board.cells);
          return { cells, ready: cells.every((c) => c >= 0) };
        },
        reward: (o) => [{ frame: 'ic_star', n: racePoints(o) }],
      },
      sy * k - 96,
      { onDeliver: (slot) => this.deliver(slot) },
    );
    // 丢弃（卖掉）按钮：选中物品时出现
    this.sell = roundButton(
      this,
      W - 80,
      this.scale.height - 60,
      'ic_coin',
      t('shaadi.duel.toss'),
      () => {
        const sel = this.view.selected;
        if (sel < 0) return;
        if (this.step([RACE_MOVE.SELL, sel])) this.view.select(-1);
        this.sell.setVisible(false);
      },
      { size: 80 },
    );
    this.sell.setDepth(700).setVisible(false);
    const tipW = this.scale.width - 210;
    const tipY = this.scale.height - 46;
    this.add
      .rectangle(this.scale.width / 2 - 60, tipY, tipW + 24, 46, 0x2a0a18, 0.55)
      .setDepth(699)
      .setStrokeStyle(2, 0xe8b64a, 0.5);
    label(this, this.scale.width / 2 - 60, tipY, t('shaadi.duel.tip'), {
      size: 22,
      color: CREAM,
      maxWidth: tipW,
    }).setDepth(700);
  }

  /** 重连：按服务器记下的步重放 */
  private resync(moves: number[][]) {
    const g = new RaceGame(this.seed);
    for (const m of moves) if (!g.apply(m)) break;
    this.race = g;
    this.moves = moves.map((m) => m.slice());
    this.sent = moves.length;
    // BoardView 拿的是 race.board 的引用（getter），直接对齐显示
    this.view.sync();
    this.orders.refresh();
    this.setScore(g.score, false);
  }

  // ───────── 操作 ─────────

  private step(mv: number[]): boolean {
    if (!this.live) return false;
    const before = this.race.score;
    if (!this.race.apply(mv)) return false;
    this.moves.push(mv);
    this.flush();
    const ev = this.race.lastEvents;
    if (mv[0] !== RACE_MOVE.DRAG) this.view.play(ev as BoardViewEvent[]);
    for (const e of ev) {
      if (e.t === 'orderDone') {
        const slot = e.slot;
        const p = this.orders.pos(slot);
        Sfx.play('deliver', { volume: 0.8 });
        this.orders.delivered(slot, () => this.orders.replace(slot));
        this.time.delayedCall(420, () => {
          floatText(this, p.x, p.y, `+${num(e.points)}`, {
            size: 40,
            color: '#FFE27A',
            depth: 905,
          });
          this.setScore(this.race.score, true);
        });
      }
    }
    if (this.race.score === before) this.time.delayedCall(60, () => this.orders.refresh());
    if (this.race.over) this.finishSelf();
    return true;
  }

  private onTap(cell: number) {
    const c = this.race.board.cells[cell];
    if (!c) {
      this.view.select(-1);
      this.sell.setVisible(false);
      return;
    }
    if (c.k === 'gen') {
      this.view.select(cell);
      this.sell.setVisible(false);
      if (!this.step([RACE_MOVE.TAP, cell])) {
        const info = this.race.genInfo(cell);
        if (info && info.stepsLeft > 0)
          toast(this, t('shaadi.duel.cool', { n: info.stepsLeft }), 1200);
        else toast(this, t('shaadi.boardFull'), 1200);
        this.view.nudge(cell);
      }
      return;
    }
    this.view.select(cell);
    const canToss = c.k === 'item' && !isResource(c.chain);
    this.sell.setVisible(canToss);
    if (canToss) {
      this.sell.setSub(t('shaadi.duel.toss'));
      floatText(
        this,
        this.view.world(cell).x,
        this.view.world(cell).y - 50,
        itemName(c.chain, c.tier),
        { size: 24, depth: 905, hold: 300 },
      );
    }
  }

  private deliver(slot: number) {
    if (!this.step([RACE_MOVE.DELIVER, slot])) toast(this, t('shaadi.notReady'), 1200);
  }

  private setScore(n: number, animate: boolean) {
    const from = this.shown;
    this.shown = n;
    if (!animate) {
      this.scoreTx.setText(num(n));
      return;
    }
    this.tweens.addCounter({
      from,
      to: n,
      duration: 500,
      onUpdate: (tw) => this.scoreTx.setText(num(Math.round(tw.getValue() ?? n))),
    });
    punch(this.scoreTx, 0.3);
    Sfx.play('star', { volume: 0.6 });
  }

  private flush() {
    const party = this.party;
    if (!party) return;
    while (this.sent < this.moves.length) {
      if (!party.send({ t: 'place', n: this.sent, mv: this.moves[this.sent] })) return;
      this.sent++;
    }
  }

  private finishSelf() {
    if (!this.live) return;
    this.live = false;
    this.view.enabled = false;
    this.waiting(t('shaadi.duel.stuck'));
  }

  // ───────── 计时 / 对手 ─────────

  private startClock(endIn: number) {
    this.endAt = Date.now() + endIn;
    this.time.addEvent({ delay: 250, loop: true, callback: () => this.tickClock() });
    this.tickClock();
  }

  private tickClock() {
    const left = Math.max(0, this.endAt - Date.now());
    const sec = Math.ceil(left / 1000);
    this.timer.setText(`⏱ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);
    this.timer.setColor(sec <= 10 ? '#FF6B5B' : '#FFFFFF');
    if (sec <= 10 && sec > 0 && this.live && left % 1000 > 750)
      Sfx.play('ui_click', { volume: 0.4 });
    if (left <= 0 && this.live) {
      this.live = false;
      this.view.enabled = false;
      Sfx.play('gameover', { volume: 0.5 });
      this.waiting(t('party.timeUp'));
      if (!this.party) this.time.delayedCall(1200, () => this.practiceEnd());
    }
  }

  private chipsFor(members: Array<{ pid: string; name: string }>, scores: Map<string, number>) {
    const W = this.scale.width;
    const n = Math.max(1, members.length);
    const cw = Math.min(170, (W - 520) / n + 120);
    members.forEach((m, i) => {
      const x = 360 + (i - (n - 1) / 2) * cw;
      const c = this.add.container(Math.min(W - 300, x), 46).setDepth(700);
      const bg = this.add.graphics();
      bg.fillStyle(0x1d2b53, 0.85).fillRoundedRect(-cw / 2 + 4, -25, cw - 8, 50, 25);
      c.add(bg);
      c.add(
        avatar(
          this,
          -cw / 2 + 30,
          0,
          m,
          40,
          this.party ? memberColor(this.party, m.pid) : 0x5bba47,
        ),
      );
      const sc = label(this, 14, 0, num(scores.get(m.pid) ?? 0), {
        size: 24,
        color: '#FFFFFF',
        maxWidth: cw - 70,
      });
      c.add(sc);
      this.chips.push({ c, score: sc, pid: m.pid });
    });
  }

  private onScore(pid: string, score: number, over: boolean) {
    const chip = this.chips.find((c) => c.pid === pid);
    if (!chip) return;
    chip.score.setText(num(score));
    this.tweens.add({ targets: chip.c, scale: 1.1, duration: 90, yoyo: true });
    if (over) chip.c.setAlpha(0.55);
  }

  private waiting(text: string) {
    const { width: W, height: H } = this.scale;
    const box = this.add.container(W / 2, H / 2).setDepth(880);
    const g = this.add.graphics();
    g.fillStyle(0x120c2a, 0.85).fillRoundedRect(-300, -90, 600, 180, 36);
    box.add(g);
    box.add(label(this, 0, -28, text, { size: 40, color: GOLD, maxWidth: 560 }));
    box.add(label(this, 0, 36, t('party.waitOthers'), { size: 26, color: CREAM }));
    popIn(this, box);
    if (this.party) this.add.existing(emoteBar(this, this.party, W / 2, H - 80, 60).setDepth(882));
  }

  // ───────── 房间 ─────────

  private follow() {
    const party = this.party!;
    let started = false;
    const offs = [
      party.follow((m: PartyMsg) => {
        if (m.t === 'race:start') {
          const st = m as unknown as RaceStart;
          if (started) {
            const mv = st.moves ?? [];
            const same =
              st.round === this.round &&
              mv.length <= this.moves.length &&
              mv.every((x, i) => x.join() === this.moves[i]!.join());
            if (same) {
              this.sent = mv.length;
              this.flush();
            } else this.scene.restart({ party: true });
            return;
          }
          started = true;
          this.round = st.round;
          this.build(st.seed);
          const scores = new Map(st.scores.map((x) => [x.pid, x.score]));
          this.chipsFor(
            (party.room?.members ?? []).filter((x) => x.pid !== party.me),
            scores,
          );
          this.startClock(st.endIn);
          if (st.moves?.length) {
            this.resync(st.moves);
            this.live = true;
            this.view.enabled = true;
            return;
          }
          countdown(this, st.startIn, () => {
            this.live = true;
            this.view.enabled = true;
          });
        } else if (m.t === 'race:score') {
          if (m.pid === party.me)
            this.setScore(m.score as number, (m.score as number) !== this.shown);
          else this.onScore(m.pid as string, m.score as number, !!m.over);
        } else if (m.t === 'race:reject') this.resync(m.moves as number[][]);
        else if (m.t === 'race:end') {
          this.live = false;
          this.ended = true;
          if (this.view) this.view.enabled = false;
          this.time.delayedCall(300, () =>
            this.results(
              m.results as Array<{ pid: string; name: string; score: number; place: number }>,
            ),
          );
        }
      }),
      party.on('emote', (m) => {
        const chip = this.chips.find((c) => c.pid === m.pid);
        if (chip) popEmote(this, chip.c.x, chip.c.y + 60, m.e as number);
        else if (m.pid === party.me) popEmote(this, this.scale.width / 2, 240, m.e as number);
      }),
      party.on('offline', () => this.timer.setColor('#FFB4A2')),
      party.on('online', () => {
        this.timer.setColor('#FFFFFF');
        this.flush();
      }),
    ];
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => offs.forEach((f) => f()));
  }

  // ───────── 练习赛（和机器人） ─────────

  private practice() {
    const seed = (Math.random() * 0xffffffff) >>> 0;
    this.build(seed);
    this.bot = new RaceGame(seed);
    this.chipsFor([{ pid: 'bot', name: 'Chintu' }], new Map([['bot', 0]]));
    this.chips[0]!.c.add(this.add.image(-50, 0, ATLAS, 'p_chintu').setScale(0.26));
    this.startClock(PRACTICE_MS + 3000);
    countdown(this, 3000, () => {
      this.live = true;
      this.view.enabled = true;
      this.time.addEvent({
        delay: 950,
        loop: true,
        callback: () => {
          const b = this.bot;
          if (!b || !this.live || b.over) return;
          const mv = raceBotMove(b);
          if (mv && b.apply(mv)) this.onScore('bot', b.score, b.over);
        },
      });
    });
    (window as unknown as { __shaadi?: object }).__shaadi = {
      scene: this,
      race: () => this.race,
      step: (m: number[]) => this.step(m),
    };
  }

  private practiceEnd() {
    const me = this.race.score;
    const bot = this.bot?.score ?? 0;
    const rows = [
      { pid: 'me', name: t('party.you'), score: me, place: me >= bot ? 1 : 2 },
      { pid: 'bot', name: 'Chintu', score: bot, place: me >= bot ? 2 : 1 },
    ].sort((a, b) => a.place - b.place);
    this.results(rows, 'me');
  }

  private results(
    rows: Array<{ pid: string; name: string; score: number; place: number }>,
    meId?: string,
  ) {
    const { width: W, height: H } = this.scale;
    const me = meId ?? this.party?.me ?? '';
    const mine = rows.find((r) => r.pid === me);
    const won = mine?.place === 1;
    Sfx.play(won ? 'win' : 'gameover', { volume: 0.7 });
    if (won) confetti(this, 120);
    dim(this, 0.6).setDepth(900);
    const ph = 330 + rows.length * 84;
    const panel = this.add.container(W / 2, H / 2 - 40).setDepth(901);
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
      const g = this.add.graphics();
      g.fillStyle(r.pid === me ? 0xffc93c : 0x1d2b53, r.pid === me ? 0.45 : 0.08).fillRoundedRect(
        -290,
        y - 36,
        580,
        72,
        20,
      );
      panel.add(g);
      panel.add(
        label(this, -250, y, r.place === 1 ? '🥇' : r.place === 2 ? '🥈' : `#${r.place}`, {
          size: 34,
          color: INK,
          stroke: false,
        }),
      );
      panel.add(
        avatar(
          this,
          -185,
          y,
          r,
          54,
          this.party ? memberColor(this.party, r.pid) : r.pid === 'bot' ? 0x5bba47 : 0xe84a7f,
        ),
      );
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
    const party = this.party;
    if (party) {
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
            goto(this, 'Menu');
          },
          { width: 250, height: 84, fontSize: 28, style: 'plain' },
        ),
      );
      this.add.existing(emoteBar(this, party, W / 2, H - 70, 60).setDepth(902));
    } else {
      panel.add(
        makeButton(this, 0, by, t('shaadi.duel.again'), () => this.scene.restart({}), {
          width: 420,
          height: 96,
          icon: 'btn_retry',
        }),
      );
      panel.add(
        makeButton(this, 0, by + 100, t('common.home'), () => goto(this, 'Menu'), {
          width: 300,
          height: 84,
          style: 'plain',
        }),
      );
    }
    popIn(this, panel);
  }

  private confirmLeave() {
    if (this.ended || (!this.party && !this.live)) return goto(this, 'Menu');
    const { width: W, height: H } = this.scale;
    const shade = dim(this, 0.55).setDepth(950);
    const panel = this.add.container(W / 2, H / 2).setDepth(951);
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
          this.party?.leave();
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
}

export { GOLD_N };
