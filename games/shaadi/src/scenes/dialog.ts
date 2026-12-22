/**
 * 剧情对白框：人物头像（说话时轻轻点头）+ 名牌 + 打字机文字 + "点一下继续"箭头。
 * 文案格式：每行 `人物id: 台词`，多行用换行分开（见 content/i18n 的 shaadi.story.*）。
 */
import Phaser from 'phaser';
import { Sfx } from '../../../_kit/src/audio';
import { FONT, INK } from '../../../_kit/src/fx';
import { t } from '../../../_kit/src/i18n';
import { label } from '../../../_kit/src/ui';
import { PERSONS, type PersonId } from '../logic/orders';
import { ATLAS, GOLD_N, MAROON, personName } from './art';

let dialogs = 0;
/** 自动化测试用：现在有没有对白框 */
const setDebug = () => ((window as unknown as { __dialogs?: number }).__dialogs = dialogs);

export interface Line {
  who: PersonId;
  text: string;
}

/** 剧情 key（逻辑层给的 story.xxx）→ 台词列表。第二季没写到的件用通用台词。 */
export function storyLines(key: string): Line[] {
  let raw = t(`shaadi.${key}`);
  if (raw === `shaadi.${key}` && key.startsWith('story.s2.')) {
    const generic = /_(\d)$/.exec(key);
    raw = t(generic ? `shaadi.story.s2.piece${Number(generic[1])}` : `shaadi.story.s2.generic`);
    if (raw.startsWith('shaadi.')) raw = t(`shaadi.${key.replace('s2.', '')}`);
  }
  return parseLines(raw);
}

export function parseLines(raw: string): Line[] {
  const out: Line[] = [];
  for (const row of raw.split('\n')) {
    const m = /^\s*([a-z]+)\s*:\s*(.+)$/.exec(row);
    if (m && (PERSONS as readonly string[]).includes(m[1]!))
      out.push({ who: m[1] as PersonId, text: m[2]!.trim() });
    else if (row.trim()) out.push({ who: 'pinky', text: row.trim() });
  }
  return out;
}

/**
 * 播放一串台词，全部点完后 resolve。点一下：没打完 → 打完；打完 → 下一句。
 * y 是对白框中心（默认屏幕下部）。
 */
export function playDialog(
  scene: Phaser.Scene,
  lines: Line[],
  o: { y?: number; depth?: number; happy?: boolean } = {},
): Promise<void> {
  return new Promise((resolve) => {
    if (!lines.length) return resolve();
    dialogs++;
    setDebug();
    const { width: W, height: H } = scene.scale;
    const depth = o.depth ?? 1200;
    const y = o.y ?? H - 210;
    // 点哪儿都行：透明挡板
    const hit = scene.add
      .rectangle(0, 0, W, H, 0x000000, 0.001)
      .setOrigin(0)
      .setDepth(depth)
      .setInteractive();
    const shade = scene.add.graphics().setDepth(depth);
    shade.fillStyle(0x1d2b53, 0.25).fillRect(0, 0, W, H);
    shade.fillGradientStyle(0x1d2b53, 0x1d2b53, 0x1d2b53, 0x1d2b53, 0, 0, 0.6, 0.6);
    shade.fillRect(0, y - 300, W, H - y + 300);
    shade.setAlpha(0);
    scene.tweens.add({ targets: shade, alpha: 1, duration: 220 });

    const box = scene.add.container(W / 2, y).setDepth(depth + 1);
    const bg = scene.add.image(0, 0, ATLAS, 'dialog');
    bg.setScale(Math.min(1, (W - 28) / bg.width));
    const bw = bg.displayWidth;
    const bh = bg.displayHeight;
    const portrait = scene.add.image(-bw / 2 + 92, -bh / 2 - 34, ATLAS, 'p_dadi').setScale(0.98);
    const nameBg = scene.add.graphics();
    const nameTx = label(scene, 0, 0, '', { size: 28, color: '#FFF4DC', strokeThickness: 5 });
    const tx = scene.add
      .text(-bw / 2 + 44, -bh / 2 + 58, '', {
        fontFamily: FONT,
        fontSize: '31px',
        fontStyle: 'bold',
        color: INK,
        lineSpacing: 6,
        wordWrap: { width: bw - 92, useAdvancedWrap: true },
      })
      .setOrigin(0, 0);
    const arrow = scene.add.triangle(bw / 2 - 54, bh / 2 - 44, 0, 0, 24, 0, 12, 16, MAROON);
    arrow.setStrokeStyle(3, GOLD_N);
    scene.tweens.add({ targets: arrow, y: arrow.y + 8, duration: 420, yoyo: true, repeat: -1 });
    box.add([bg, nameBg, nameTx, portrait, tx, arrow]);
    box.setScale(0.7).setAlpha(0);
    scene.tweens.add({ targets: box, scale: 1, alpha: 1, duration: 300, ease: 'Back.Out' });

    let i = -1;
    let full = '';
    let shown = 0;
    let typing: Phaser.Time.TimerEvent | null = null;
    let nod: Phaser.Tweens.Tween | null = null;

    const next = () => {
      i++;
      if (i >= lines.length) return finish();
      const line = lines[i]!;
      const frame = `p_${line.who}${o.happy && i === lines.length - 1 ? '_happy' : ''}`;
      portrait.setFrame(frame);
      portrait.setScale(0.6);
      scene.tweens.add({ targets: portrait, scale: 0.98, duration: 260, ease: 'Back.Out' });
      const nm = personName(line.who);
      nameTx.setText(nm);
      const nw = Math.max(140, nameTx.width + 44);
      const nx = -bw / 2 + 180 + nw / 2;
      const ny = -bh / 2 + 6;
      nameTx.setPosition(nx, ny);
      nameBg.clear();
      nameBg.fillStyle(0x1d2b53, 1).fillRoundedRect(nx - nw / 2 - 3, ny - 23, nw + 6, 46, 23);
      nameBg.fillStyle(MAROON, 1).fillRoundedRect(nx - nw / 2, ny - 20, nw, 40, 20);
      nameBg.lineStyle(2, GOLD_N, 1).strokeRoundedRect(nx - nw / 2 + 3, ny - 17, nw - 6, 34, 17);
      full = line.text;
      shown = 0;
      tx.setText('');
      arrow.setVisible(false);
      nod?.stop();
      nod = scene.tweens.add({
        targets: portrait,
        angle: { from: -3, to: 3 },
        duration: 180,
        yoyo: true,
        repeat: -1,
      });
      typing?.remove();
      const chars = [...full];
      typing = scene.time.addEvent({
        delay: 26,
        repeat: chars.length - 1,
        callback: () => {
          shown++;
          tx.setText(chars.slice(0, shown).join(''));
          if (shown % 3 === 0) Sfx.play('tap', { volume: 0.18, rate: 1.4 + Math.random() * 0.3 });
          if (shown >= chars.length) done();
        },
      });
    };
    const done = () => {
      typing?.remove();
      typing = null;
      tx.setText(full);
      shown = full.length;
      arrow.setVisible(true);
      nod?.stop();
      portrait.setAngle(0);
    };
    const finish = () => {
      hit.destroy();
      scene.tweens.add({
        targets: shade,
        alpha: 0,
        duration: 200,
        onComplete: () => shade.destroy(),
      });
      scene.tweens.add({
        targets: box,
        alpha: 0,
        y: box.y + 40,
        duration: 200,
        ease: 'Cubic.In',
        onComplete: () => {
          box.destroy();
          dialogs--;
          setDebug();
          resolve();
        },
      });
    };
    hit.on('pointerup', () => {
      if (typing) done();
      else {
        Sfx.play('tap', { volume: 0.5 });
        next();
      }
    });
    next();
  });
}
