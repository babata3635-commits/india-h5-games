import { describe, expect, it } from 'vitest';
import { GAMES, findGame, gameUrl } from './games';

describe('games registry', () => {
  it('has unique slugs and gameIds', () => {
    expect(new Set(GAMES.map((g) => g.slug)).size).toBe(GAMES.length);
    expect(new Set(GAMES.map((g) => g.gameId)).size).toBe(GAMES.length);
  });

  it('builds the production url on the lobby origin', () => {
    const g = findGame('sun-runner-demo')!;
    const r = gameUrl(g, { dev: false, hostOrigin: 'https://khelo24.pages.dev', lang: 'hi' });
    expect(r.origin).toBe('https://khelo24.pages.dev');
    expect(r.url).toBe(
      'https://khelo24.pages.dev/games/sun-runner-demo/index.html?host=https%3A%2F%2Fkhelo24.pages.dev&lang=hi',
    );
  });

  it('uses the dev server in development', () => {
    const g = findGame('sun-runner-demo')!;
    const r = gameUrl(g, { dev: true, hostOrigin: 'http://localhost:3000', lang: 'en' });
    expect(r.origin).toBe('http://localhost:5174');
  });
});
