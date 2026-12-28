import { describe, expect, it } from 'vitest';
import { flatten } from '../src/i18n';

type Tree = Parameters<typeof flatten>[0];
const files = {
  ...import.meta.glob<Tree>('../../../content/i18n/*.json', { eager: true, import: 'default' }),
  ...import.meta.glob<Tree>('../../*/i18n/*.json', { eager: true, import: 'default' }),
};
const slots = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();

describe('Hinglish 文案（hl.json）', () => {
  for (const [path, tree] of Object.entries(files)) {
    if (!path.endsWith('/en.json')) continue;
    it(path, () => {
      const en = flatten(tree);
      const file = files[path.replace('en.json', 'hl.json')];
      expect(file, '缺 hl.json').toBeTruthy();
      const hl = flatten(file!);
      expect(Object.keys(hl).sort()).toEqual(Object.keys(en).sort());
      for (const [k, s] of Object.entries(hl)) {
        expect(slots(s), k).toBe(slots(en[k]!));
        expect(s, k).not.toMatch(/[\u0900-\u097f]/); // 不能有天城文
      }
    });
  }
});
