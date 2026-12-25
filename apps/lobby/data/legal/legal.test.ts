import { describe, expect, it } from 'vitest';
import { LEGAL_VALUES, fillLegal } from './config';
import type { LegalDoc } from './types';
import termsEn from './terms.en';
import termsHi from './terms.hi';
import privacyEn from './privacy.en';
import privacyHi from './privacy.hi';

const pairs: [string, LegalDoc, LegalDoc][] = [
  ['terms', termsEn, termsHi],
  ['privacy', privacyEn, privacyHi],
];

const allText = (doc: LegalDoc) =>
  [doc.title, doc.intro, ...doc.sections.flatMap((s) => [s.title, ...s.body.flatMap((b) => (typeof b === 'string' ? [b] : b.ul))])];

it('has a real last-updated date', () => {
  expect(LEGAL_VALUES.UPDATED).toMatch(/^\d{1,2} [A-Z][a-z]+ \d{4}$/);
});

describe.each(pairs)('%s', (_name, en, hi) => {
  it('English and Hindi have the same sections in the same order', () => {
    expect(hi.sections.map((s) => s.id)).toEqual(en.sections.map((s) => s.id));
    hi.sections.forEach((s, i) => {
      const shape = (d: LegalDoc['sections'][number]) => d.body.map((b) => (typeof b === 'string' ? 'p' : `ul${b.ul.length}`));
      expect(shape(s), s.id).toEqual(shape(en.sections[i]));
    });
  });

  it('uses only known placeholders, and every one gets filled', () => {
    for (const text of [...allText(en), ...allText(hi)]) {
      for (const [, key] of text.matchAll(/\{\{([A-Z_]+)\}\}/g)) expect(Object.keys(LEGAL_VALUES)).toContain(key);
      expect(fillLegal(text)).not.toMatch(/\{\{/);
      // 没填的占位符都写成 [ ... ]，不能出现在正式页面上
      expect(fillLegal(text)).not.toMatch(/\[[^\]]*\]/);
    }
  });

  it('uses the same placeholders in both languages', () => {
    const keys = (d: LegalDoc) => new Set(allText(d).flatMap((t) => [...t.matchAll(/\{\{([A-Z_]+)\}\}/g)].map((m) => m[1])));
    expect([...keys(hi)].sort()).toEqual([...keys(en)].sort());
  });
});
