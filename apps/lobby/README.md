# Play India / india-h5-games

A mobile-first Indian casual games hub built with Next.js App Router, Tailwind CSS, and a lightweight PWA manifest.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Project notes

- `data/games.json` is the content registry. Add an external GameDistribution or GameMonetize entry with `type: "external"` and an `iframeUrl`.
- `/games/mini-cricket` and `/games/2048` are self-contained demo games with no external runtime dependencies.
- The game detail shell includes an iframe, full-screen control, ad placeholder, WhatsApp sharing, and India-focused SEO copy.
- The English / हिन्दी toggle is ready for wiring to translated copy as the catalogue grows.
