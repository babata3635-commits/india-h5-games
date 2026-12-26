import { describe, expect, it } from 'vitest';
import { READY_GAMES, parseIds } from './pages/ItemAds';

describe('道具广告设置', () => {
  it('其他游戏输入框：逗号、空格、中文逗号都能拆，去重、去掉不像 id 的', () => {
    expect(parseIds('bagh, Bhoot，sadak  bagh')).toEqual(['bagh', 'bhoot', 'sadak']);
    expect(parseIds('  ')).toEqual([]);
    expect(parseIds('a b!, ok_1')).toEqual(['a', 'ok_1']);
  });

  it('试水的三款都在已改好的名单里', () => {
    expect(READY_GAMES.map((g) => g.id)).toEqual(['jod', 'qila', 'jet']);
  });
});
