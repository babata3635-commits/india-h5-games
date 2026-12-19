import Phaser from 'phaser';
import { Sfx } from '../../../_kit/src/audio';
import { CREAM, GOLD, INK, confetti, goto } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { getParty, type Party, type PartyMsg } from '../../../_kit/src/party';
import { avatar, emoteBar, memberColor, popEmote } from '../../../_kit/src/partyui';
import { SunSDK } from '../../../_kit/src/sdk';
import { dim, label, makeButton, makePanel, popIn, toast } from '../../../_kit/src/ui';

/**
 * Rangoli Blocks 好友限时比分的界面层：顶部计时 + 对手分数条、结束排名。
 * 走子校验和计分在服务端（同一个种子重放），这里只负责显示。
 */
export interface RaceStart {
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

export class RaceHud {
  readonly party: Party;
  private scene: Phaser.Scene;
  private endAt = 0;
  private timer!: Phaser.GameObjects.Text;
  private chips: Chip[] = [];
  private scores = new Map<string, number>();
  private ended = false;
  private offline!: Phaser.GameObjects.Text;
  timeUp = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.party = getParty()!;
  }

  /** 顶部：计时 + 对手分数 */
  build(start: RaceStart) {
    const s = this.scene;
    const { width: W } = s.scale;
    this.endAt = Date.now() + start.endIn;
    this.timer = label(s, W / 2, 62, '', { size: 48, color: '#FFFFFF' });
    this.offline = label(s, W / 2, 104, t('party.reconnecting'), {
      size: 22,
      color: '#FFB4A2',
    }).setVisible(false);
    for (const x of start.scores) this.scores.set(x.pid, x.score);
    const others = (this.party.room?.members ?? []).filter((m) => m.pid !== this.party.me);
    const n = Math.max(1, others.length);
    const cw = Math.min(150, (W - 40) / n);
    others.forEach((m, i) => {
      const x = W / 2 + (i - (n - 1) / 2) * cw;
      const c = s.add.container(x, 136);
      const bg = s.add.graphics();
      bg.fillStyle(0x1d2b53, 0.7).fillRoundedRect(-cw / 2 + 4, -26, cw - 8, 52, 26);
      c.add(bg);
      c.add(avatar(s, -cw / 2 + 30, 0, m, 40, memberColor(this.party, m.pid)));
      const sc = label(s, 12, 0, num(this.scores.get(m.pid) ?? 0), {
        size: 26,
        color: '#FFFFFF',
        maxWidth: cw - 70,
      });
      c.add(sc);
      this.chips.push({ c, score: sc, pid: m.pid });
    });
    s.time.addEvent({ delay: 250, loop: true, callback: () => this.tickTimer() });
    this.tickTimer();
    const offs = [
      this.party.on('offline', () => this.offline.setVisible(true)),
      this.party.on('online', () => this.offline.setVisible(false)),
      this.party.on('emote', (m) => {
        const chip = this.chips.find((c) => c.pid === m.pid);
        if (chip) popEmote(s, chip.c.x, chip.c.y + 60, m.e as number);
        else if (m.pid === this.party.me) popEmote(s, W / 2, 240, m.e as number);
      }),
      this.party.on('error', (m) => toast(s, String(m.code))),
    ];
    s.events.once(Phaser.Scenes.Events.SHUTDOWN, () => offs.forEach((f) => f()));
  }

  private tickTimer() {
    const left = Math.max(0, this.endAt - Date.now());
    const sec = Math.ceil(left / 1000);
    this.timer.setText(`⏱ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);
    this.timer.setColor(sec <= 10 ? '#FF6B5B' : '#FFFFFF');
    if (sec <= 10 && sec > 0 && !this.timeUp && left % 1000 > 750)
      Sfx.play('ui_click', { volume: 0.4 });
    if (left <= 0 && !this.timeUp) {
      this.timeUp = true;
      this.scene.events.emit('race:timeup');
    }
  }

  onScore(m: PartyMsg) {
    const pid = m.pid as string;
    const score = m.score as number;
    this.scores.set(pid, score);
    const chip = this.chips.find((c) => c.pid === pid);
    if (!chip) return;
    chip.score.setText(num(score));
    this.scene.tweens.add({ targets: chip.c, scale: 1.12, duration: 90, yoyo: true });
    if (m.over) chip.c.setAlpha(0.55);
  }

  /** 自己棋盘满了 / 时间到：等别人 */
  waiting(text: string) {
    const s = this.scene;
    const { width: W, height: H } = s.scale;
    const box = s.add.container(W / 2, H / 2).setDepth(280);
    const g = s.add.graphics();
    g.fillStyle(0x120c2a, 0.82).fillRoundedRect(-300, -90, 600, 180, 36);
    box.add(g);
    box.add(label(s, 0, -28, text, { size: 40, color: GOLD, maxWidth: 560 }));
    box.add(label(s, 0, 36, t('party.waitOthers'), { size: 26, color: CREAM }));
    popIn(s, box);
  }

  /** 结束：排名面板 */
  results(m: PartyMsg) {
    if (this.ended) return;
    this.ended = true;
    const s = this.scene;
    const { width: W, height: H } = s.scale;
    const rows = m.results as Array<{ pid: string; name: string; score: number; place: number }>;
    const mine = rows.find((r) => r.pid === this.party.me);
    const won = mine?.place === 1;
    Sfx.play(won ? 'win' : 'gameover', { volume: 0.7 });
    if (won) confetti(s, 120);
    dim(s, 0.6).setDepth(300);
    const ph = 330 + rows.length * 84;
    const panel = s.add.container(W / 2, H / 2 - 40).setDepth(301);
    panel.add(makePanel(s, 640, ph));
    let y = -ph / 2 + 64;
    panel.add(
      label(s, 0, y, won ? t('party.youWin') : t('party.place', { n: mine?.place ?? '-' }), {
        size: 50,
        color: INK,
        stroke: false,
      }),
    );
    y += 76;
    for (const r of rows) {
      const me = r.pid === this.party.me;
      const g = s.add.graphics();
      g.fillStyle(me ? 0xffc93c : 0x1d2b53, me ? 0.45 : 0.08).fillRoundedRect(
        -290,
        y - 36,
        580,
        72,
        20,
      );
      panel.add(g);
      panel.add(
        label(
          s,
          -250,
          y,
          r.place === 1 ? '🥇' : r.place === 2 ? '🥈' : r.place === 3 ? '🥉' : `#${r.place}`,
          { size: 34, color: INK, stroke: false },
        ),
      );
      panel.add(avatar(s, -185, y, r, 54, memberColor(this.party, r.pid)));
      panel.add(
        label(s, -145, y, r.name, {
          size: 30,
          color: INK,
          stroke: false,
          align: 'left',
          maxWidth: 260,
        }).setOrigin(0, 0.5),
      );
      panel.add(
        label(s, 270, y, num(r.score), { size: 34, color: '#F2542D', stroke: false }).setOrigin(
          1,
          0.5,
        ),
      );
      y += 84;
    }
    const by = ph / 2 - 150;
    const host = this.party.isHost;
    panel.add(
      host
        ? makeButton(s, 0, by, t('party.rematch'), () => this.party.send({ t: 'start' }), {
            width: 420,
            height: 96,
            icon: 'btn_retry',
          })
        : label(s, 0, by, t('party.waitRematch'), {
            size: 28,
            color: '#5a6690',
            stroke: false,
            wrap: 560,
          }),
    );
    panel.add(
      makeButton(
        s,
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
        s,
        150,
        by + 100,
        t('party.leave'),
        () => {
          this.party.leave();
          goto(s, 'Menu');
        },
        { width: 250, height: 84, fontSize: 28, style: 'plain' },
      ),
    );
    popIn(s, panel);
    s.add.existing(emoteBar(s, this.party, W / 2, H - 70, 60).setDepth(302));
    // 对局结束后房间回到可以“再来一局”的状态；看房间名单请回等待房间
    const back = makeButton(
      s,
      W / 2,
      H / 2 + ph / 2 + 10,
      t('party.room'),
      () => goto(s, 'Party', { back: true }),
      {
        width: 280,
        height: 72,
        fontSize: 26,
        style: 'secondary',
      },
    ).setDepth(302);
    void back;
  }
}
