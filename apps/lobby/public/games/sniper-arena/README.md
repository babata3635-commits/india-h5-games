# Shooting-Game--AS3-
A shooting Game on Action Script 3

## JavaScript Remake

The game has been remade in plain JavaScript (HTML5 canvas, no dependencies) — open `public/index.html` in any browser to play, or serve the `public/` folder.

- **Red targets** score points (bullseye = 100), **gold targets** give +150 and +2 seconds, **black decoys** cost -100 and reset your combo.
- **4 weapons**: Pistol, Shotgun (spread), SMG (hold to fire), Sniper (2x points, pierces stacked targets).
- Switch with `1-4` or mouse wheel, reload with `R`. Combo multiplier up to x5, high score saved locally.

## Deploy on Render

`render.yaml` is a Render Blueprint for a static site that serves `public/`.

1. Push this repo to GitHub.
2. Render dashboard -> **New +** -> **Blueprint** -> pick the `Shooting-Game` repo -> **Apply**.
3. Render creates the `shooting-range` static site; every push to `master` redeploys it.

No build step, no server — just `public/index.html` + `public/game.js`.

![alt tag](https://raw.githubusercontent.com/Ierofantis/Shooting-Game--AS3-/master/pictures/Untitled-1.jpg)


http://www.fastswf.com/Kz6ObCM
