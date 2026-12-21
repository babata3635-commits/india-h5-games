import Phaser from 'phaser';
import { Sfx } from './audio';
import { CREAM, FONT, GOLD, INK, fadeIn, floatText, goto } from './fx';
import { t } from './i18n';
import {
  clearRoomFromUrl,
  createRoom,
  getParty,
  joinRoom,
  parseRoomCode,
  type Member,
  type Party,
  type PartyFail,
  type PartyMsg,
} from './party';
import { SunSDK } from './sdk';
import { iconButton, label, makeButton, makePanel, toast } from './ui';

/**
 * 好友对战的公共界面：等待房间（PartyScene）、头像、表情条、错误提示。
 * 游戏只要 registerParty({...}) 一次，并在菜单里放一个按钮调 openFriendsBattle(scene)。
 */
export interface PartyGame {
  gameId: string;
  /** 菜单场景 key（离开房间回到这里） */
  menu: string;
  /** 对局场景 key：收到 race:start / ludo:sync / turn:sync 时启动，data = { party: true } */
  play: string;
  /** 画背景 */
  background(scene: Phaser.Scene): void;
}

let game: PartyGame | null = null;
export function registerParty(g: PartyGame) {
  game = g;
}

export const EMOTES = ['👍', '😂', '😮', '😡', '🔥', '🙏', '👏', '😎'];
export const SEAT_COLORS = [0xf2542d, 0x3b82f6, 0x5bba47, 0xffc93c, 0xe84a7f, 0x1fa398];

/** 头像：彩色圆 + 名字首字母 */
export function avatar(
  scene: Phaser.Scene,
  x: number,
  y: number,
  m: { name: string },
  size: number,
  color: number,
) {
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  g.fillStyle(0x000000, 0.25).fillCircle(0, size * 0.06, size / 2);
  g.fillStyle(color, 1).fillCircle(0, 0, size / 2);
  g.lineStyle(Math.max(3, size / 16), 0xffffff, 1).strokeCircle(0, 0, size / 2);
  c.add(g);
  const ch = [...(m.name.trim() || '?')][0]!.toUpperCase();
  c.add(label(scene, 0, 0, ch, { size: Math.round(size * 0.5), color: '#FFFFFF' }));
  return c;
}

export function failText(reason: PartyFail | 'replaced' | string) {
  switch (reason) {
    case 'unsupported':
      return t('party.err.unsupported');
    case 'ROOM_NOT_FOUND':
      return t('party.err.notFound');
    case 'ROOM_FULL':
      return t('party.err.full');
    case 'IN_PROGRESS':
      return t('party.err.inProgress');
    case 'PARTY_UNAVAILABLE':
      return t('party.err.unavailable');
    case 'replaced':
      return t('party.err.replaced');
    case 'WRONG_GAME':
      return t('party.err.otherGame');
    case 'badCode':
      return t('party.err.badCode');
    default:
      return t('party.err.network');
  }
}

/** 菜单里的“好友对战”按钮：进入选择页（建房 / 输入房间码加入） */
export function openFriendsBattle(scene: Phaser.Scene) {
  goto(scene, 'Party', {});
}

/** 开局时地址上带 ?room=（点邀请链接进来）：直接进房间。返回 true 表示已跳转 */
export function autoJoin(scene: Phaser.Scene, code: string | null): boolean {
  if (!code) return false;
  clearRoomFromUrl();
  goto(scene, 'Party', { code });
  return true;
}

/** 屏幕底部一排表情；点了发给房间里所有人 */
export function emoteBar(scene: Phaser.Scene, party: Party, x: number, y: number, size = 64) {
  const c = scene.add.container(x, y);
  const gap = size * 1.12;
  EMOTES.forEach((e, i) => {
    const bx = (i - (EMOTES.length - 1) / 2) * gap;
    const bg = scene.add.circle(bx, 0, size / 2, 0x000000, 0.28);
    const tx = scene.add
      .text(bx, 0, e, { fontSize: `${Math.round(size * 0.62)}px` })
      .setOrigin(0.5);
    bg.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
      if (!party.send({ t: 'emote', e: i })) return;
      scene.tweens.add({ targets: tx, scale: 1.35, duration: 90, yoyo: true });
    });
    c.add([bg, tx]);
  });
  return c;
}

/** 在 (x, y) 冒出一个表情 */
export function popEmote(scene: Phaser.Scene, x: number, y: number, e: number) {
  const s = EMOTES[e];
  if (!s) return;
  const tx = scene.add
    .text(x, y, s, { fontSize: '72px' })
    .setOrigin(0.5)
    .setDepth(900)
    .setScale(0.3);
  scene.tweens.add({ targets: tx, scale: 1, y: y - 50, duration: 260, ease: 'Back.Out' });
  scene.tweens.add({
    targets: tx,
    alpha: 0,
    y: y - 120,
    delay: 1100,
    duration: 400,
    onComplete: () => tx.destroy(),
  });
}

const fmtDur = (sec: number) => (sec % 60 === 0 ? t('party.min', { n: sec / 60 }) : `${sec}s`);

/** 等待房间：房间码、邀请、玩家列表、选项、开始。 */
export class PartyScene extends Phaser.Scene {
  private party: Party | null = null;
  private offs: Array<() => void> = [];
  private body!: Phaser.GameObjects.Container;
  private status!: Phaser.GameObjects.Text;
  private rows = new Map<string, { x: number; y: number }>();

  constructor() {
    super('Party');
  }

  init() {
    this.offs = [];
    this.rows = new Map();
    this.party = null;
  }

  private codeInput: HTMLInputElement | null = null;

  create(data: { create?: boolean; code?: string; back?: boolean }) {
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    game?.background(this);
    this.add.rectangle(0, 0, W, H, 0x120c2a, 0.45).setOrigin(0);
    iconButton(this, 62, 62, 'btn_home', () => this.leave(), 76);
    label(this, W / 2, 140, t('party.title'), { size: 64, color: GOLD, strokeThickness: 10 });
    this.status = label(this, W / 2, H / 2, t('party.connecting'), { size: 36, color: CREAM });
    this.body = this.add.container(0, 0);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.offs.forEach((f) => f());
      this.dropInput();
    });

    const cur = getParty();
    if (data.back && cur) this.attach(cur);
    else if (data.create || data.code) void this.open(data);
    else this.choose();
  }

  /** 选择页：创建房间，或输入好友给的房间码加入 */
  private choose() {
    const { width: W, height: H } = this.scale;
    this.status.setVisible(false);
    this.body.removeAll(true);
    const cy = H / 2 - 40;

    this.body.add(
      makeButton(
        this,
        W / 2,
        cy - 250,
        `＋ ${t('party.create')}`,
        () => this.go({ create: true }),
        {
          width: 520,
          height: 118,
        },
      ),
    );
    this.body.add(label(this, W / 2, cy - 130, t('party.or'), { size: 30, color: CREAM }));

    const card = this.add.container(W / 2, cy + 90);
    card.add(makePanel(this, W - 80, 340));
    card.add(label(this, 0, -118, t('party.joinTitle'), { size: 34, color: INK, stroke: false }));
    const box = this.add.graphics();
    box.fillStyle(0xffffff, 1).fillRoundedRect(-230, -70, 460, 104, 22);
    box.lineStyle(4, 0x5a6690, 0.5).strokeRoundedRect(-230, -70, 460, 104, 22);
    card.add(box);
    const submit = () => {
      const code = parseRoomCode(this.codeInput?.value ?? '');
      if (!code) {
        toast(this, failText('badCode'));
        this.codeInput?.focus();
        return;
      }
      this.go({ code });
    };
    card.add(makeButton(this, 0, 104, t('party.join'), submit, { width: 320, height: 96 }));
    this.body.add(card);
    this.makeInput(W / 2, cy + 90 - 18, 460, 104, submit);
  }

  private go(data: { create?: boolean; code?: string }) {
    Sfx.play('ui_click');
    this.dropInput();
    this.body.removeAll(true);
    this.status.setText(t('party.connecting')).setVisible(true);
    void this.open(data);
  }

  /** 画布上叠一个真正的输入框（手机能弹键盘、能粘贴） */
  private makeInput(x: number, y: number, w: number, h: number, onEnter: () => void) {
    this.dropInput();
    const el = document.createElement('input');
    el.type = 'text';
    el.inputMode = 'text';
    el.autocomplete = 'off';
    el.spellcheck = false;
    el.setAttribute('autocapitalize', 'characters');
    el.setAttribute('aria-label', t('party.code'));
    el.placeholder = t('party.codeHint');
    Object.assign(el.style, {
      position: 'fixed',
      zIndex: '10',
      border: '0',
      outline: 'none',
      background: 'transparent',
      color: '#1b1f3b',
      textAlign: 'center',
      fontWeight: '800',
      letterSpacing: '0.25em',
      textTransform: 'uppercase',
      fontFamily: FONT,
      padding: '0',
    } as Partial<CSSStyleDeclaration>);
    el.addEventListener('input', () => {
      // 粘贴整条邀请消息时直接取出房间码
      const code = parseRoomCode(el.value);
      if (code && el.value.length > 6) el.value = code;
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') onEnter();
    });
    document.body.appendChild(el);
    this.codeInput = el;
    const place = () => {
      const r = this.game.canvas.getBoundingClientRect();
      const k = r.width / this.scale.width;
      Object.assign(el.style, {
        left: `${r.left + (x - w / 2) * k}px`,
        top: `${r.top + (y - h / 2) * k}px`,
        width: `${w * k}px`,
        height: `${h * k}px`,
        fontSize: `${Math.round(48 * k)}px`,
      });
    };
    place();
    window.addEventListener('resize', place);
    this.scale.on(Phaser.Scale.Events.RESIZE, place);
    this.offs.push(() => {
      window.removeEventListener('resize', place);
      this.scale.off(Phaser.Scale.Events.RESIZE, place);
    });
  }

  private dropInput() {
    this.codeInput?.remove();
    this.codeInput = null;
  }

  private async open(data: { create?: boolean; code?: string }) {
    if (!game) return;
    const r = data.code ? await joinRoom(data.code, game.gameId) : await createRoom(game.gameId);
    if (!this.scene.isActive()) return r.ok ? r.party.close() : undefined;
    if (!r.ok) return this.showFail(r.reason);
    this.attach(r.party);
  }

  private attach(p: Party) {
    this.party = p;
    if (p.failed) return this.showFail(p.failed);
    this.offs.push(
      p.on('room', () => this.render()),
      p.on('fail', (m) => this.showFail(m.reason as PartyFail)),
      p.on('offline', () => this.status.setText(t('party.reconnecting')).setVisible(true)),
      p.on('online', () => this.render()),
      p.on('emote', (m) => {
        const at = this.rows.get(m.pid as string);
        if (at) popEmote(this, at.x, at.y, m.e as number);
      }),
      p.on('error', (m) => toast(this, failText(m.code as string))),
      p.on('race:start', () => this.toGame()),
      p.on('ludo:sync', () => this.toGame()),
      p.on('turn:sync', () => this.toGame()),
    );
    if (p.room) this.render();
  }

  private toGame() {
    if (!game) return;
    Sfx.play('ui_click');
    goto(this, game.play, { party: true });
  }

  private showFail(reason: PartyFail | 'replaced') {
    const { width: W, height: H } = this.scale;
    this.body.removeAll(true);
    this.status.setVisible(false);
    const panel = this.add.container(W / 2, H / 2);
    panel.add(makePanel(this, 600, 420));
    panel.add(label(this, 0, -110, '😕', { size: 80, stroke: false }));
    panel.add(
      label(this, 0, 0, failText(reason), { size: 32, color: INK, stroke: false, wrap: 520 }),
    );
    panel.add(
      makeButton(this, 0, 130, t('common.home'), () => this.leave(), { width: 300, height: 92 }),
    );
    this.body.add(panel);
  }

  private leave() {
    this.party?.leave();
    if (game) goto(this, game.menu);
  }

  private render() {
    const p = this.party;
    const room = p?.room;
    if (!p || !room) return;
    if (room.status === 'playing') return; // 马上会收到对局消息
    const { width: W, height: H } = this.scale;
    this.status.setVisible(false);
    this.body.removeAll(true);
    this.rows.clear();

    // 房间码 + 邀请
    const card = this.add.container(W / 2, 290);
    card.add(makePanel(this, W - 80, 200));
    card.add(label(this, 0, -62, t('party.code'), { size: 26, color: '#5a6690', stroke: false }));
    card.add(
      label(this, 0, -8, room.code.split('').join(' '), { size: 64, color: INK, stroke: false }),
    );
    card.add(
      makeButton(
        this,
        0,
        64,
        t('party.invite'),
        () => SunSDK.share({ kind: 'room', room: room.code }),
        {
          width: 360,
          height: 76,
          fontSize: 30,
        },
      ),
    );
    this.body.add(card);

    // 选项（房主能改）
    const optY = 450;
    const isHost = p.isHost;
    const chips: Array<{ text: string; on: boolean; send: () => void }> =
      room.kind === 'race'
        ? (room.durations ?? [])
            .slice()
            .sort((a, b) => a - b)
            .map((d) => ({
              text: fmtDur(d),
              on: room.opts.duration === d,
              send: () => p.send({ t: 'opts', duration: d }),
            }))
        : [2, 4].map((n) => ({
            text: t(n === 2 ? 'party.quick' : 'party.classic'),
            on: room.opts.tokens === n,
            send: () => p.send({ t: 'opts', tokens: n }),
          }));
    this.body.add(
      label(this, W / 2, optY - 4, t(room.kind === 'race' ? 'party.time' : 'party.mode'), {
        size: 26,
        color: CREAM,
      }),
    );
    const cw = Math.min(200, (W - 80) / chips.length - 16);
    chips.forEach((c, i) => {
      const x = W / 2 + (i - (chips.length - 1) / 2) * (cw + 16);
      const b = makeButton(
        this,
        x,
        optY + 56,
        c.text,
        () => (isHost ? c.send() : toast(this, t('party.hostOnly'))),
        {
          width: cw,
          height: 72,
          fontSize: 28,
          style: c.on ? 'primary' : 'secondary',
        },
      );
      if (!isHost && !c.on) b.setAlpha(0.5);
      this.body.add(b);
    });

    // 玩家
    const top = optY + 140;
    // 行要停在“至少邀请 1 位好友”提示和开始按钮上方
    const rowH = Math.min(96, (H - top - 380) / room.max);
    this.body.add(
      label(this, W / 2, top, t('party.players', { n: room.members.length, max: room.max }), {
        size: 28,
        color: CREAM,
      }),
    );
    for (let i = 0; i < room.max; i++) {
      const m: Member | undefined = room.members[i];
      const y = top + 50 + i * rowH + rowH / 2;
      const bg = this.add.graphics();
      bg.fillStyle(0x1d2b53, m ? 0.75 : 0.3).fillRoundedRect(
        60,
        y - rowH / 2 + 6,
        W - 120,
        rowH - 12,
        22,
      );
      this.body.add(bg);
      if (!m) {
        this.body.add(
          label(this, W / 2, y, t('party.waitingSeat'), {
            size: 26,
            color: '#8f9bc0',
            stroke: false,
          }),
        );
        continue;
      }
      const av = avatar(this, 120, y, m, rowH * 0.66, SEAT_COLORS[i % SEAT_COLORS.length]!);
      av.setAlpha(m.online ? 1 : 0.4);
      this.body.add(av);
      const nm = m.pid === p.me ? `${m.name} (${t('party.you')})` : m.name;
      this.body.add(
        label(this, 175, y, nm, {
          size: 30,
          color: m.online ? '#FFFFFF' : '#8f9bc0',
          align: 'left',
          maxWidth: W - 400,
        }).setOrigin(0, 0.5),
      );
      if (m.pid === room.host)
        this.body.add(
          label(this, W - 90, y, `👑 ${t('party.host')}`, { size: 24, color: GOLD }).setOrigin(
            1,
            0.5,
          ),
        );
      else if (!m.online)
        this.body.add(
          label(this, W - 90, y, t('party.away'), {
            size: 22,
            color: '#8f9bc0',
            stroke: false,
          }).setOrigin(1, 0.5),
        );
      this.rows.set(m.pid, { x: W - 160, y });
    }

    // 底部：开始 / 等房主
    const online = room.members.filter((m) => m.online).length;
    const by = H - 230;
    if (isHost) {
      const ready = online >= room.min;
      const b = makeButton(
        this,
        W / 2,
        by,
        room.status === 'ended' ? t('party.rematch') : t('party.start'),
        () => (ready ? p.send({ t: 'start' }) : toast(this, t('party.needMore'))),
        { width: 440, height: 116, icon: 'btn_play' },
      );
      b.setEnabled(ready);
      if (!ready) b.setInteractive();
      this.body.add(b);
      if (!ready)
        this.body.add(label(this, W / 2, by - 84, t('party.needMore'), { size: 26, color: CREAM }));
    } else {
      this.body.add(
        label(this, W / 2, by, t('party.waitHost'), { size: 32, color: CREAM, wrap: W - 120 }),
      );
    }
    this.body.add(emoteBar(this, p, W / 2, H - 80, 66));
    if (!p.online) this.status.setText(t('party.reconnecting')).setVisible(true).setDepth(10);
  }
}

/** 对局中顶部的“对手”条用：房间成员（按入房顺序）→ 颜色 */
export function memberColor(party: Party, pid: string) {
  const i = party.room?.members.findIndex((m) => m.pid === pid) ?? -1;
  return SEAT_COLORS[(i < 0 ? 0 : i) % SEAT_COLORS.length]!;
}

/**
 * 开局倒计时 3-2-1-Go。按真实时间走（不用 Phaser 的时钟：手机卡顿或切到后台时游戏时钟会变慢，
 * 而服务器按真实时间开始计时）。
 */
export function countdown(scene: Phaser.Scene, ms: number, done: () => void) {
  const { width: W, height: H } = scene.scale;
  const end = Date.now() + ms;
  if (ms <= 0) return done();
  const tx = label(scene, W / 2, H / 2, '', {
    size: 200,
    color: GOLD,
    strokeThickness: 18,
  }).setDepth(950);
  let shown = -1;
  // 场景创建过程中 isActive() 还是 false，所以用关闭事件判断场景还在不在
  let alive = true;
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => (alive = false));
  const step = () => {
    if (!alive) return;
    const left = end - Date.now();
    const k = Math.max(0, Math.ceil(left / 1000));
    if (k !== shown) {
      shown = k;
      tx.setText(k > 0 ? String(k) : t('party.go'))
        .setScale(1.6)
        .setAlpha(1);
      Sfx.play(k > 0 ? 'ui_click' : 'win', { volume: 0.6 });
      scene.tweens.add({ targets: tx, scale: 1, duration: 300, ease: 'Back.Out' });
    }
    if (left <= 0) {
      scene.tweens.add({
        targets: tx,
        alpha: 0,
        delay: 350,
        duration: 250,
        onComplete: () => tx.destroy(),
      });
      done();
      return;
    }
    setTimeout(step, Math.min(100, left));
  };
  step();
}

export { floatText, type PartyMsg };
