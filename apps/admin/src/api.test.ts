import { expect, it } from 'vitest';
import { toCsv } from './api';

it('CSV 里的逗号、引号、换行会被正确转义', () => {
  expect(
    toCsv([
      ['code', 'source'],
      ['SUN-1', 'a,b'],
      ['SUN-2', 'say "hi"'],
    ]),
  ).toBe('code,source\nSUN-1,"a,b"\nSUN-2,"say ""hi"""\n');
});
