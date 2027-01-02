import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * 高画质档只换贴图内容、不换帧坐标，所以 2 倍图必须照着当前的 1 倍图排。
 * 1 倍图重新打包过却没重做 2 倍图，画面会整个错位，这里拦住。重做方法见 content/art/pipeline/hd/README.md。
 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');

/** WebP 的宽高（VP8X / VP8 / VP8L 三种头） */
function webpSize(file: string): [number, number] {
  const b = readFileSync(file);
  const kind = b.toString('latin1', 12, 16);
  if (kind === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  const v = b.readUInt32LE(21);
  return [(v & 0x3fff) + 1, ((v >>> 14) & 0x3fff) + 1];
}

type Rect = { x: number; y: number; w: number; h: number };
function layoutHash(json: string) {
  const { frames } = JSON.parse(readFileSync(json, 'utf8')) as {
    frames: Record<string, { frame: Rect }>;
  };
  const rows = Object.keys(frames)
    .sort()
    .map((n) => {
      const { x, y, w, h } = frames[n]!.frame;
      return `${n}:${x},${y},${w},${h}`;
    });
  return createHash('sha1').update(rows.join('\n')).digest('hex').slice(0, 12);
}

const dirs = [
  ...readdirSync(join(ROOT, 'games')).map((g) => join(ROOT, 'games', g, 'assets')),
  join(ROOT, 'content/art/ui'),
].filter((d) => existsSync(join(d, 'hd')));

describe('2x art matches the 1x art it replaces', () => {
  it.each(dirs.map((d) => [d.slice(ROOT.length + 1), d]))('%s', (_, dir) => {
    const files = (readdirSync(dir, { recursive: true }) as string[]).filter(
      (f) => !f.startsWith('hd'),
    );
    const layout = JSON.parse(readFileSync(join(dir, 'hd/layout.json'), 'utf8')) as Record<
      string,
      string
    >;
    for (const hd of readdirSync(join(dir, 'hd')).filter((f) => f.endsWith('.webp'))) {
      const key = basename(hd, '.webp');
      const one = files.find((f) => basename(f) === hd);
      expect(one, `${hd}: no 1x image`).toBeDefined();
      const [w, h] = webpSize(join(dir, one!));
      expect(webpSize(join(dir, 'hd', hd)), `${hd}: size`).toEqual([w * 2, h * 2]);
      const json = files.find((f) => basename(f) === `${key}.json`);
      if (json) expect(layout[key], `${hd}: redo the 2x atlas`).toBe(layoutHash(join(dir, json)));
    }
  });
});
