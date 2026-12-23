import { describe, expect, it } from 'vitest';
import { noticeProblem, type Notice } from './pages/Notice';

const item: Notice['items'][number] = {
  id: 'a',
  enabled: true,
  cutIn: false,
  textEn: 'Hello',
  textHi: '',
  holdSec: 10,
  popup: false,
  titleEn: '',
  titleHi: '',
  bodyEn: '',
  bodyHi: '',
  imageEn: '',
  imageHi: '',
  link: '',
};
const check = (patch: Partial<typeof item>, intervalSec = 60) =>
  noticeProblem({ enabled: true, intervalSec, items: [{ ...item, ...patch }] });

describe('系统通知保存前检查', () => {
  it('填一种语言就能存；没启用的草稿不查内容', () => {
    expect(check({})).toBe('');
    expect(check({ textEn: '', textHi: 'नमस्ते' })).toBe('');
    expect(check({ enabled: false, textEn: '', popup: true })).toBe('');
  });
  it('缺内容、停留时间、弹窗内容、地址不对时说出是哪一条', () => {
    expect(check({ textEn: ' ' })).toContain('第 1 条');
    expect(check({ holdSec: 2 })).toContain('秒数');
    expect(check({ popup: true })).toContain('弹窗');
    expect(check({ popup: true, imageEn: 'http://a.com/a.png' })).toContain('https');
    expect(check({}, -1)).toContain('间隔');
  });
});
