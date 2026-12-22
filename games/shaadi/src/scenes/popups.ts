/**
 * 弹窗：每日礼物、每日小任务、升级礼包、体力不足、合成链、新生成器展示、生成器冷却。
 * 都用 art.ts 的 popup()（mehndi 花边面板 + 木牌标题）。
 */
import Phaser from 'phaser';
import { Sfx } from '../../../_kit/src/audio';
import { INK } from '../../../_kit/src/fx';
import { glowPulse, ring } from '../../../_kit/src/fx2';
import { num, t } from '../../../_kit/src/i18n';
import { label, makeButton, spendButton, toast } from '../../../_kit/src/ui';
import { DAILY_GIFTS, ENERGY_HARD_CAP, ENERGY_MAX, TOOL_PRICE, type Gift } from '../logic/economy';
import type { GameEvent } from '../logic/game';
import { CHAINS, maxTier, type ChainId } from '../logic/items';
import { buySun, clock, game, markDirty, sunLeft, sunShown, today } from '../state';
import {
  ATLAS,
  CHAIN_COLOR,
  GOLD_N,
  MAROON,
  genName,
  ink,
  itemImage,
  itemName,
  popup,
  rewardRow,
  chainName,
} from './art';
import { giftItems } from './rewards';

type Done = (events: GameEvent[], from: { x: number; y: number }) => void;

const giftText = (g: Gift) => {
  const it = giftItems(g);
  return it.map((x) => (x.n ? `×${num(x.n)}` : '')).join(' ');
};

// ───────── 每日礼物 ─────────

export function dailyPopup(scene: Phaser.Scene, done: Done) {
  const g = game();
  const st = g.dailyStatus(today());
  const W = 640;
  const H = 640;
  const p = popup(scene, W, H, t('shaadi.daily.title'));
  p.panel.add(ink(scene, 0, -H / 2 + 92, t('shaadi.daily.body'), 26, '#6a4a6e', W - 100));
  const cw = 132;
  const ch = 150;
  const cells: Phaser.GameObjects.Container[] = [];
  DAILY_GIFTS.forEach((gift, i) => {
    const big = i === 6;
    const row = i < 4 ? 0 : 1;
    const inRow = row === 0 ? 4 : 3;
    const col = row === 0 ? i : i - 4;
    const w = big ? cw * 1.6 : cw;
    let x = (col - (inRow - 1) / 2) * (cw + 12);
    if (row === 1) {
      // 第二行：两个普通格 + 一个宽格（第 7 天），整体居中
      const total = cw * 2 + cw * 1.6 + 24;
      const left = -total / 2;
      x =
        col === 0
          ? left + cw / 2
          : col === 1
            ? left + cw * 1.5 + 12
            : left + cw * 2 + 24 + (cw * 1.6) / 2;
    }
    const y = -60 + row * (ch + 16);
    const c = scene.add.container(x, y);
    const claimed = i < st.index || (i === st.index && !st.canClaim && false);
    const today2 = i === st.index && st.canClaim;
    const gg = scene.add.graphics();
    gg.fillStyle(0x1d2b53, 1).fillRoundedRect(-w / 2 - 3, -ch / 2 - 3, w + 6, ch + 6, 18);
    gg.fillStyle(today2 ? 0xffe9a8 : claimed ? 0xd9cbb8 : 0xfff8ea, 1).fillRoundedRect(
      -w / 2,
      -ch / 2,
      w,
      ch,
      16,
    );
    if (today2)
      gg.lineStyle(4, GOLD_N, 1).strokeRoundedRect(-w / 2 + 4, -ch / 2 + 4, w - 8, ch - 8, 13);
    c.add(gg);
    c.add(ink(scene, 0, -ch / 2 + 22, t('shaadi.daily.day', { n: i + 1 }), 22, '#7a1f3d'));
    const items = giftItems(gift);
    items.forEach((it, k) => {
      const ix = (k - (items.length - 1) / 2) * 52;
      const img = scene.add.image(ix, 8, ATLAS, it.frame);
      img.setScale((items.length > 1 ? 50 : 66) / Math.max(img.width, img.height));
      c.add(img);
    });
    c.add(ink(scene, 0, ch / 2 - 26, giftText(gift), 22, INK, w - 12));
    if (claimed) {
      c.setAlpha(0.7);
      c.add(scene.add.image(w / 2 - 22, -ch / 2 + 22, ATLAS, 'tick').setScale(0.55));
    }
    if (today2) {
      scene.tweens.add({
        targets: c,
        scale: 1.05,
        duration: 600,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    }
    p.panel.add(c);
    cells.push(c);
  });
  const btn = makeButton(
    scene,
    0,
    H / 2 - 70,
    st.canClaim ? t('shaadi.daily.claim') : t('shaadi.daily.come'),
    () => {
      if (!st.canClaim) return p.close();
      const r = g.claimDaily(today());
      if (!r.ok) return p.close();
      markDirty();
      Sfx.play('levelup', { volume: 0.6 });
      const c = cells[st.index]!;
      const from = { x: p.panel.x + c.x, y: p.panel.y + c.y };
      ring(scene, from.x, from.y, { color: GOLD_N, from: 30, to: 160, ms: 500, depth: 1010 });
      p.close(() => done(r.events, from));
    },
    { width: 340, height: 92, style: st.canClaim ? 'primary' : 'secondary' },
  );
  p.panel.add(btn);
  return p;
}

// ───────── 每日小任务 ─────────

const QUEST_ICON: Record<string, string> = {
  tap: 'gen_phool',
  merge: 'phool_3',
  deliver: 'card',
  decor: 'ic_star',
  collect: 'coin_2',
  craft: 'mithai_5',
};

export function questsPopup(scene: Phaser.Scene, done: Done) {
  const g = game();
  g.syncDay(today());
  const list = g.questList();
  const W = 640;
  const H = 210 + list.length * 140 + 110;
  const p = popup(scene, W, H, t('shaadi.quests.title'));
  let y = -H / 2 + 100;
  p.panel.add(ink(scene, 0, y, t('shaadi.quests.body'), 24, '#6a4a6e', W - 100));
  y += 70;
  list.forEach((q, i) => {
    const c = scene.add.container(0, y + 50);
    const gg = scene.add.graphics();
    gg.fillStyle(0x1d2b53, 0.12).fillRoundedRect(-W / 2 + 40, -58, W - 80, 116, 20);
    gg.fillStyle(0xffffff, 0.75).fillRoundedRect(-W / 2 + 42, -56, W - 84, 112, 18);
    c.add(gg);
    const ic = scene.add.image(-W / 2 + 100, 0, ATLAS, QUEST_ICON[q.kind] ?? 'ic_star');
    ic.setScale(76 / Math.max(ic.width, ic.height));
    c.add(ic);
    c.add(
      ink(
        scene,
        -W / 2 + 150,
        -24,
        t(`shaadi.${q.textKey}`, { n: q.target }),
        25,
        INK,
        300,
      ).setOrigin(0, 0.5),
    );
    // 进度条
    const bw = 260;
    const k = Math.min(1, q.progress / q.target);
    const bar = scene.add.graphics();
    bar.fillStyle(0x1d2b53, 1).fillRoundedRect(-W / 2 + 150, 10, bw, 24, 12);
    bar.fillStyle(0x3a2a4e, 1).fillRoundedRect(-W / 2 + 152, 12, bw - 4, 20, 10);
    if (k > 0)
      bar
        .fillStyle(q.done ? 0x5bba47 : 0xffb627, 1)
        .fillRoundedRect(-W / 2 + 152, 12, Math.max(20, (bw - 4) * k), 20, 10);
    c.add(bar);
    c.add(
      label(scene, -W / 2 + 150 + bw / 2, 22, `${num(q.progress)}/${num(q.target)}`, {
        size: 18,
        color: '#FFFFFF',
        strokeThickness: 4,
      }),
    );
    const rw = giftItems(q.reward)[0];
    if (q.claimed) {
      c.add(scene.add.image(W / 2 - 110, 0, ATLAS, 'tick').setScale(0.9));
      c.setAlpha(0.75);
    } else if (q.done) {
      const b = makeButton(
        scene,
        W / 2 - 112,
        0,
        `${t('shaadi.claim')}`,
        () => {
          const r = g.claimQuest(i);
          if (!r.ok) return;
          markDirty();
          Sfx.play('star', { volume: 0.7 });
          const from = { x: p.panel.x + W / 2 - 112, y: p.panel.y + c.y };
          p.close(() => done(r.events, from));
        },
        { width: 150, height: 72, fontSize: 26 },
      );
      c.add(b);
      scene.tweens.add({ targets: b, scale: 1.06, duration: 500, yoyo: true, repeat: -1 });
    } else if (rw) {
      const im = scene.add.image(W / 2 - 132, 0, ATLAS, rw.frame);
      im.setScale(50 / Math.max(im.width, im.height));
      c.add([im, ink(scene, W / 2 - 80, 2, `×${num(rw.n)}`, 26)]);
    }
    p.panel.add(c);
    y += 140;
  });
  // 三个都领完的额外奖励
  const bonus = scene.add.container(0, H / 2 - 74);
  const can = g.canClaimQuestBonus();
  bonus.add(ink(scene, -90, 0, t('shaadi.quests.bonus'), 24, '#7a1f3d', 300));
  bonus.add(
    rewardRow(
      scene,
      [
        { frame: 'tool_scissors', n: 1 },
        { frame: 'ic_bolt', n: 10 },
      ],
      42,
    ).setPosition(150, -6),
  );
  if (can) {
    bonus.removeAll(true);
    bonus.add(
      makeButton(
        scene,
        0,
        0,
        t('shaadi.quests.bonusClaim'),
        () => {
          const r = g.claimQuestBonus();
          if (!r.ok) return;
          markDirty();
          Sfx.play('levelup', { volume: 0.6 });
          p.close(() => done(r.events, { x: p.panel.x, y: p.panel.y + H / 2 - 74 }));
        },
        { width: 420, height: 84, fontSize: 28 },
      ),
    );
  } else if (g.quests.bonus) bonus.setAlpha(0.5);
  p.panel.add(bonus);
}

/** 有没有能领的（红点） */
export function questsReady(): boolean {
  const g = game();
  return g.questList().some((q) => q.done && !q.claimed) || g.canClaimQuestBonus();
}

// ───────── 升级 ─────────

export function levelUpPopup(
  scene: Phaser.Scene,
  level: number,
  gift: Gift,
  onCollect: (from: { x: number; y: number }) => void,
) {
  const W = 560;
  const H = 580;
  Sfx.play('levelup', { volume: 0.8 });
  const p = popup(scene, W, H, t('shaadi.levelUp'), { noClose: true, depth: 1100 });
  const rays = scene.add.image(0, -90, 'fx-rays').setTint(GOLD_N).setAlpha(0.8);
  rays.setScale(360 / Math.max(1, rays.width));
  scene.tweens.add({ targets: rays, angle: 360, duration: 9000, repeat: -1 });
  p.panel.addAt(rays, 2);
  const badge = scene.add.container(0, -100);
  const bg = scene.add.graphics();
  bg.fillStyle(0x1d2b53, 1).fillCircle(0, 0, 74);
  bg.fillStyle(0x3a2a6e, 1).fillCircle(0, 0, 68);
  bg.lineStyle(6, 0x7fd1f2, 1).strokeCircle(0, 0, 62);
  badge.add([
    bg,
    scene.add.image(0, -18, ATLAS, 'ic_xp').setScale(0.7),
    label(scene, 0, 18, String(level), { size: 64, color: '#FFFFFF', strokeThickness: 8 }),
  ]);
  badge.setScale(0);
  scene.tweens.add({ targets: badge, scale: 1, duration: 500, delay: 150, ease: 'Back.Out' });
  p.panel.add(badge);
  p.panel.add(ink(scene, 0, 20, t('shaadi.levelGift'), 26, '#6a4a6e'));
  const items = giftItems(gift).map((x) => (x.frame === 'tool_energy' ? { ...x, n: 0 } : x));
  const row = rewardRow(
    scene,
    items.map((x) => ({ frame: x.frame, n: x.n || t('shaadi.refill') })),
    60,
  );
  row.setPosition(0, 96);
  p.panel.add(row);
  p.panel.add(
    makeButton(
      scene,
      0,
      H / 2 - 64,
      t('shaadi.collect'),
      () => p.close(() => onCollect({ x: p.panel.x, y: p.panel.y + 96 })),
      { width: 320, height: 90 },
    ),
  );
}

// ───────── 体力不足 ─────────

export function energyPopup(
  scene: Phaser.Scene,
  o: { done: Done; boltCells: number; onBolts?: () => void },
) {
  const g = game();
  const W = 600;
  const H = 640;
  const p = popup(scene, W, H, t('shaadi.energy.title'));
  const icon = scene.add.image(0, -170, ATLAS, 'tool_energy').setScale(1.4);
  p.panel.add(icon);
  glowPulse(icon, { color: 0x7fd1f2, scale: 1.4, ms: 900 });
  const tx = ink(scene, 0, -70, '', 28, INK, W - 80);
  p.panel.add(tx);
  const upd = () => {
    const n2 = g.nextEnergyIn(Date.now());
    const fullIn = n2 > 0 ? n2 + Math.max(0, ENERGY_MAX - g.energy - 1) * 120000 : 0;
    tx.setText(
      g.energy >= ENERGY_MAX
        ? t('shaadi.energy.full', { n: num(g.energy) })
        : t('shaadi.energy.next', { t: clock(n2), full: clock(fullIn) }),
    );
  };
  upd();
  const timer = scene.time.addEvent({ delay: 1000, loop: true, callback: upd });
  p.panel.once(Phaser.GameObjects.Events.DESTROY, () => timer.remove());
  let y = 20;
  if (sunShown('extra_moves') && g.energy < ENERGY_HARD_CAP) {
    const b = spendButton(
      scene,
      0,
      y,
      'extra_moves',
      undefined,
      () => {
        void buySun(scene, 'extra_moves').then((ev) => {
          if (!ev) return;
          p.close(() => o.done(ev, { x: p.panel.x, y: p.panel.y - 170 }));
        });
      },
      { text: t('shaadi.energy.bottle'), width: 460, height: 96 },
    );
    p.panel.add(b);
    p.panel.add(
      ink(scene, 0, y + 64, t('shaadi.sunLeft', { n: sunLeft('extra_moves') }), 20, '#8a7090'),
    );
    y += 120;
  }
  if (o.boltCells > 0) {
    p.panel.add(
      makeButton(
        scene,
        0,
        y + 10,
        t('shaadi.energy.bolts', { n: o.boltCells }),
        () => p.close(() => o.onBolts?.()),
        {
          width: 460,
          height: 84,
          style: 'secondary',
          fontSize: 26,
        },
      ),
    );
    y += 104;
  } else {
    p.panel.add(ink(scene, 0, y + 24, t('shaadi.energy.chain'), 22, '#6a4a6e', W - 110));
    y += 80;
  }
  p.panel.add(
    makeButton(scene, 0, H / 2 - 66, t('shaadi.energy.wait'), () => p.close(), {
      width: 300,
      height: 80,
      style: 'plain',
    }),
  );
}

// ───────── 合成链 ─────────

export function chainPopup(scene: Phaser.Scene, chain: ChainId, current = 0) {
  const n = maxTier(chain);
  const cols = 4;
  const rows = Math.ceil(n / cols);
  const W = 640;
  const H = 150 + rows * 170 + (CHAINS[chain].gen ? 50 : 0);
  const p = popup(scene, W, H, chainName(chain));
  const disc = game().flags[`d_${chain}`] ?? 0;
  let y0 = -H / 2 + 92;
  if (CHAINS[chain].gen) {
    p.panel.add(
      ink(scene, 0, y0, t('shaadi.chainFrom', { gen: genName(chain) }), 24, '#6a4a6e', W - 100),
    );
    y0 += 50;
  }
  for (let i = 0; i < n; i++) {
    const tier = i + 1;
    const r = Math.floor(i / cols);
    const c = i % cols;
    const inRow = Math.min(cols, n - r * cols);
    const x = (c - (inRow - 1) / 2) * 140;
    const y = y0 + 80 + r * 170;
    const g = scene.add.graphics();
    const on = tier === current;
    g.fillStyle(0x1d2b53, 1).fillRoundedRect(x - 60, y - 64, 120, 120, 22);
    g.fillStyle(on ? 0xffe9a8 : 0xfff8ea, 1).fillRoundedRect(x - 57, y - 61, 114, 114, 20);
    if (on) g.lineStyle(4, GOLD_N, 1).strokeRoundedRect(x - 53, y - 57, 106, 106, 17);
    p.panel.add(g);
    const known = tier <= Math.max(disc, current, 1);
    const img = itemImage(scene, x, y - 4, `${chain}_${tier}`, 100);
    if (!known) img.setTint(0x3a2a4e).setAlpha(0.55);
    p.panel.add(img);
    p.panel.add(ink(scene, x, y + 74, known ? itemName(chain, tier) : '???', 19, INK, 130));
    p.panel.add(
      label(scene, x - 44, y - 46, String(tier), {
        size: 20,
        color: '#FFFFFF',
        strokeThickness: 5,
      }),
    );
    if (i < n - 1 && c < cols - 1) {
      const ar = scene.add.triangle(x + 70, y - 4, 0, 0, 0, 16, 12, 8, MAROON).setAlpha(0.7);
      p.panel.add(ar);
    }
  }
  void CHAIN_COLOR;
}

// ───────── 新生成器 ─────────

export function unlockShow(scene: Phaser.Scene, chain: ChainId): Promise<void> {
  return new Promise((resolve) => {
    const W = 600;
    const H = 650;
    Sfx.play('unlock', { volume: 0.8 });
    const p = popup(scene, W, H, t('shaadi.unlock.title'), { noClose: true, depth: 1150 });
    const rays = scene.add.image(0, -90, 'fx-rays').setTint(CHAIN_COLOR[chain]).setAlpha(0.85);
    rays.setScale(420 / Math.max(1, rays.width));
    scene.tweens.add({ targets: rays, angle: -360, duration: 12000, repeat: -1 });
    p.panel.addAt(rays, 2);
    const gen = scene.add.image(0, -100, ATLAS, `gen_${chain}`).setScale(0);
    scene.tweens.add({ targets: gen, scale: 1.4, duration: 600, delay: 200, ease: 'Back.Out' });
    scene.tweens.add({
      targets: gen,
      y: -112,
      duration: 1200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
      delay: 800,
    });
    p.panel.add(gen);
    p.panel.add(ink(scene, 0, 44, genName(chain), 38, '#7a1f3d'));
    // 前三级预览
    const tray = scene.add.graphics();
    tray.fillStyle(0xf3dcb8, 1).fillRoundedRect(-230, 92, 460, 104, 26);
    tray.lineStyle(2, GOLD_N, 0.8).strokeRoundedRect(-230, 92, 460, 104, 26);
    p.panel.add(tray);
    for (let i = 1; i <= 4; i++) {
      const x = (i - 2.5) * 112;
      const img = itemImage(scene, x, 144, `${chain}_${i}`, 78);
      const k = img.scale;
      img.setScale(0);
      scene.tweens.add({
        targets: img,
        scale: k,
        duration: 360,
        delay: 650 + i * 110,
        ease: 'Back.Out',
      });
      p.panel.add(img);
      if (i < 4) p.panel.add(ink(scene, x + 56, 144, '›', 34, '#c0954a'));
    }
    p.panel.add(
      makeButton(scene, 0, H / 2 - 60, t('shaadi.unlock.cta'), () => p.close(() => resolve()), {
        width: 320,
        height: 86,
      }),
    );
  });
}

// ───────── 生成器冷却 ─────────

export function genCoolPopup(
  scene: Phaser.Scene,
  chain: ChainId,
  readyIn: () => number,
  o: { useClock: () => void; buyClock: () => void },
) {
  const g = game();
  const W = 560;
  const H = 520;
  const p = popup(scene, W, H, genName(chain));
  const img = scene.add.image(0, -120, ATLAS, `gen_${chain}`).setScale(0.95).setTint(0xb0a6c4);
  p.panel.add(img);
  const tx = ink(scene, 0, -10, '', 30, INK, W - 80);
  p.panel.add(tx);
  const upd = () => {
    const ms = readyIn();
    tx.setText(ms > 0 ? t('shaadi.gen.cooling', { t: clock(ms) }) : t('shaadi.gen.ready'));
    if (ms <= 0) p.close();
  };
  upd();
  const timer = scene.time.addEvent({ delay: 500, loop: true, callback: upd });
  p.panel.once(Phaser.GameObjects.Events.DESTROY, () => timer.remove());
  const have = g.tools.clock;
  p.panel.add(scene.add.image(-150, 90, ATLAS, 'tool_clock').setScale(0.8));
  if (have > 0) {
    p.panel.add(
      makeButton(
        scene,
        40,
        90,
        t('shaadi.gen.useClock', { n: have }),
        () => p.close(() => o.useClock()),
        {
          width: 300,
          height: 88,
          fontSize: 28,
        },
      ),
    );
  } else {
    p.panel.add(
      makeButton(
        scene,
        40,
        90,
        t('shaadi.buyCoins', { n: TOOL_PRICE.clock }),
        () => {
          if (g.coins < TOOL_PRICE.clock) return toast(scene, t('shaadi.noCoins'));
          p.close(() => o.buyClock());
        },
        { width: 300, height: 88, fontSize: 28, style: 'secondary' },
      ),
    );
  }
  p.panel.add(ink(scene, 0, 180, t('shaadi.gen.tip'), 22, '#6a4a6e', W - 90));
}

/** 金币 / Sun 买工具的小面板 */
export function toolShop(
  scene: Phaser.Scene,
  tool: 'wand' | 'scissors' | 'clock',
  o: { buyCoins: () => void; buySun: () => void },
) {
  const g = game();
  const W = 560;
  const H = 480;
  const p = popup(scene, W, H, t(`shaadi.tool.${tool}`));
  const img = scene.add.image(0, -110, ATLAS, `tool_${tool}`).setScale(1.3);
  p.panel.add(img);
  p.panel.add(ink(scene, 0, -10, t(`shaadi.toolDesc.${tool}`), 26, INK, W - 80));
  if (tool === 'wand') {
    if (sunShown('hint')) {
      p.panel.add(
        spendButton(scene, 0, 100, 'hint', undefined, () => p.close(() => o.buySun()), {
          text: t('shaadi.tool.buyWand'),
          width: 420,
          height: 92,
        }),
      );
      p.panel.add(ink(scene, 0, 160, t('shaadi.sunLeft', { n: sunLeft('hint') }), 20, '#8a7090'));
    } else p.panel.add(ink(scene, 0, 100, t('shaadi.tool.wandFrom'), 24, '#6a4a6e', W - 90));
  } else {
    const price = TOOL_PRICE[tool];
    p.panel.add(
      makeButton(
        scene,
        0,
        110,
        t('shaadi.buyCoins', { n: price }),
        () => {
          if (g.coins < price) return toast(scene, t('shaadi.noCoins'));
          p.close(() => o.buyCoins());
        },
        { width: 360, height: 92 },
      ),
    );
  }
}
