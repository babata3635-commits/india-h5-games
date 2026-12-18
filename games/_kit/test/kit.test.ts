import { describe, expect, it } from 'vitest';
import { audioSources } from '../src/audio';
import { flatten, format, num, pickLang } from '../src/i18n';

describe('i18n', () => {
  it('flattens nested and flat keys', () => {
    expect(flatten({ a: { b: 'x', c: { d: 'y' } }, 'e.f': 'z' })).toEqual({
      'a.b': 'x',
      'a.c.d': 'y',
      'e.f': 'z',
    });
  });
  it('formats placeholders and keeps unknown ones', () => {
    expect(format('{a} of {b}', { a: 1 })).toBe('1 of {b}');
  });
  it('uses Indian digit grouping', () => {
    expect(num(100000)).toBe('1,00,000');
  });
  it('picks a supported language', () => {
    expect(pickLang(['hi-IN'], ['en', 'hi'])).toBe('hi');
    expect(pickLang(['ta'], ['en', 'hi'])).toBe('en');
  });
});

describe('audioSources', () => {
  it('groups ogg + mp3 by key with ogg first', () => {
    const s = audioSources({ '/a/hit.mp3': 'hit.mp3', '/a/hit.ogg': 'hit.ogg' });
    expect(s).toEqual({ hit: ['hit.ogg', 'hit.mp3'] });
  });
});
