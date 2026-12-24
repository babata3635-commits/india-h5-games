import { describe, expect, it } from 'vitest';
import { CMD, digest, measure, sameCommands } from '../src/bakebox';

/** 和 Phaser Graphics 往 commandBuffer 里写的格式一样 */
const fillStyle = (color = 0xffffff, alpha = 1) => [CMD.FILL_STYLE, color, alpha];
const lineStyle = (width: number, color = 0, alpha = 1) => [CMD.LINE_STYLE, width, color, alpha];
const rect = (x: number, y: number, w: number, h: number) => [CMD.FILL_RECT, x, y, w, h];
const arc = (x: number, y: number, r: number) => [CMD.ARC, x, y, r, 0, Math.PI / 2, false, 0];

describe('measure', () => {
  it('矩形：包围盒向外留边并取整，工作量按 1 算', () => {
    const box = measure([...fillStyle(), ...rect(10.4, 20.6, 100, 50)]);
    expect(box).toEqual({ x: 7, y: 17, w: 107, h: 57, weight: 1 });
  });

  it('圆弧按整圆算范围，工作量按 40 算', () => {
    const box = measure([CMD.BEGIN_PATH, ...arc(0, 0, 30), CMD.FILL_PATH]);
    expect(box).toMatchObject({ x: -33, y: -33, w: 66, h: 66, weight: 40 });
  });

  it('描边越粗，留的边越宽', () => {
    const thin = measure([...lineStyle(2), CMD.BEGIN_PATH, CMD.MOVE_TO, 0, 0, CMD.LINE_TO, 50, 0]);
    const thick = measure([
      ...lineStyle(12),
      CMD.BEGIN_PATH,
      CMD.MOVE_TO,
      0,
      0,
      CMD.LINE_TO,
      50,
      0,
    ]);
    expect(thin).toMatchObject({ x: -3, y: -3, w: 56, h: 6, weight: 2 });
    expect(thick).toMatchObject({ x: -8, y: -8, w: 66, h: 16 });
  });

  it('三角形和渐变样式的参数个数对得上', () => {
    const box = measure([
      CMD.GRADIENT_FILL_STYLE,
      1,
      2,
      3,
      4,
      1,
      1,
      1,
      1,
      CMD.FILL_TRIANGLE,
      0,
      0,
      40,
      0,
      20,
      30,
      CMD.GRADIENT_LINE_STYLE,
      6,
      1,
      2,
      3,
      4,
      1,
      CMD.STROKE_TRIANGLE,
      0,
      0,
      40,
      0,
      20,
      30,
    ]);
    expect(box).toMatchObject({ x: -5, y: -5, w: 50, h: 40, weight: 2 });
  });

  it('带坐标变换或不认识的命令：不烘焙', () => {
    expect(measure([14, ...rect(0, 0, 10, 10), 15])).toBeNull(); // save / restore
    expect(measure([16, 5, 5, ...rect(0, 0, 10, 10)])).toBeNull(); // translate
    expect(measure([19, {}, 0, ...rect(0, 0, 10, 10)])).toBeNull(); // 贴图填充
  });

  it('空的、只有样式的、坐标不是数字的：不烘焙', () => {
    expect(measure([])).toBeNull();
    expect(measure([...fillStyle()])).toBeNull();
    expect(measure([...rect(0, Number.NaN, 10, 10)])).toBeNull();
    expect(measure([CMD.MOVE_TO, 0, 'x'])).toBeNull();
  });
});

describe('digest / sameCommands', () => {
  const a = [...fillStyle(0xff0000), ...rect(0, 0, 10, 10), ...arc(5, 5, 3)];

  it('内容一样摘要就一样，重新画一遍也一样', () => {
    const again = [...fillStyle(0xff0000), ...rect(0, 0, 10, 10), ...arc(5, 5, 3)];
    expect(digest(again)).toBe(digest(a));
    expect(sameCommands(a, again)).toBe(true);
  });

  it('颜色、位置、长度任何一个变了都能发现', () => {
    const color = [...fillStyle(0x00ff00), ...rect(0, 0, 10, 10), ...arc(5, 5, 3)];
    const moved = [...fillStyle(0xff0000), ...rect(1, 0, 10, 10), ...arc(5, 5, 3)];
    const longer = [...a, ...rect(0, 0, 1, 1)];
    for (const other of [color, moved, longer]) {
      expect(digest(other)).not.toBe(digest(a));
      expect(sameCommands(a, other)).toBe(false);
    }
  });
});
