# Local HTML5 games

Place each self-contained game in a folder under `public/games/<slug>/` with an `index.html` entry point. Add a matching `{ type: "local", provider: "Local", url: "/games/<slug>/index.html" }` record to `data/games.ts`. The app will render it in the same game shell.
