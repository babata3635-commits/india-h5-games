import { describe, expect, it } from 'vitest';
import { format, pickLang, t } from '../src/core/i18n';
import { LEVELS, getLevel } from '../src/core/levels';

describe('i18n', () => {
  it('formats variables', () => {
    expect(format('Level {n}', { n: 3 })).toBe('Level 3');
    expect(format('{a} {missing}', { a: 1 })).toBe('1 {missing}');
  });
  it('picks a supported language', () => {
    expect(pickLang(['hi-IN', 'en'], ['en', 'hi'])).toBe('hi');
    expect(pickLang(['fr'], ['en', 'hi'])).toBe('en');
  });
  it('falls back to the key', () => {
    expect(t('common.play')).toBe('Play');
    expect(t('nope.key')).toBe('nope.key');
  });
});

describe('levels', () => {
  it('loads level JSON in order', () => {
    expect(LEVELS.length).toBeGreaterThanOrEqual(3);
    expect(LEVELS.map((l) => l.id)).toEqual([...LEVELS.map((l) => l.id)].sort((a, b) => a - b));
  });
  it('generates harder levels past the last file', () => {
    const last = LEVELS[LEVELS.length - 1]!;
    const beyond = getLevel(LEVELS.length + 2);
    expect(beyond.id).toBe(LEVELS.length + 2);
    expect(beyond.speed).toBeGreaterThan(last.speed);
  });
});
