# Automation Playground

This repo will demonstrate the use of automated testing techniques.

## The games under test

The tests run against the deployed versions of four browser games:

| Game | Site | How the tests see into it |
| --- | --- | --- |
| Adventure Uncartridged | https://jeffnyman.github.io/adventure-uncartridged/ | Its `?replay=` playback mode and the room color it sets on `<body>` |
| Gauntlet Reforged | https://jeffnyman.github.io/gauntlet-reforged/ | The game's own objects, exposed as `window.game` |
| Improbable Mission | https://jeffnyman.github.io/improbable-mission/ | The DOM around the game, `localStorage`, the keyboard, and the canvas pixels |
| Tapestry | https://jeffnyman.github.io/tapestry/ | Its passages, which are page elements, and the journey it saves in `localStorage` |

## Running the tests

The same checks are written twice, once for [Playwright](https://playwright.dev/) in `tests/` and once for [Cypress](https://www.cypress.io/) in `cypress/`. Both need Node.js 20 or later. The Cypress checks also need Google Chrome installed.

```sh
npm install
npx playwright install chromium
npm test
npm run test:cypress
```

### Playwright

`npm test` runs the checks in `tests/checks`: what the games should do.

Among them, `gauntlet-invariants.spec.ts` plays every Gauntlet level with seeded random input and checks the game's rules after every frame. `gauntlet-two-player.spec.ts` does the same with a second player, the valkyrie, driven either by random input or by one of the game's buddy personas, and adds the game's two-player rules. One seed per level runs by default. To search harder, set `GAUNTLET_SEEDS`; for example, `GAUNTLET_SEEDS=20` plays 340 runs of each, which takes about a minute apiece. Every run is determined by its level and seed, so a failure names exactly what to replay.

`improbable-play.spec.ts` plays Improbable Mission black-box: it presses keys, moves the clock one game step at a time, and reads only the canvas. It plays the same random game on every palette in lockstep with vice and checks that the screens differ only in color. Two checks there are marked as expected failures, because they pin bugs in the game: furniture keeps its old colors after a palette switch, and turning the sound off changes how a random game plays out.

`tapestry.spec.ts` plays Tapestry black-box. It checks what starts the game from the title screen, then plays the first chapter from routes of held keys and fake milliseconds (`tests/support/tapestry-routes.ts`), and reads the journey the game saves at every exit: which room is next, and the path walked through each room behind, one pass per loop of time. Two checks are expected failures that pin bugs in the game: closing the cheat console with Escape starts the game, and in a browser without Web Audio, such as WebKit on Windows, a click on the game does nothing. The Cypress checks don't cover Tapestry.

`npm run test:browsers` runs the same checks in Firefox and WebKit, after `npx playwright install firefox webkit`. There, `improbable-engines.spec.ts` also plays one silent Improbable Mission game in that browser and in Chromium in lockstep, and requires every screen to match. Fake time is much slower in some browsers, WebKit on Windows especially, so this takes several minutes.

`npm run test:player` runs `tests/player`, the pieces of a player that can win Improbable Mission, built step by step. Unlike everything else here, it works with a local build of the game, because it reads the game's state from its source modules. Clone [improbable-mission](https://github.com/jeffnyman/improbable-mission), run `npm ci` there, and start its dev server with `npx vite --port 5399 --strictPort`. Without the server, these checks skip. To use another address, set `IMPROBABLE_DEV_URL`. Surveying every room, about ten minutes, runs only with `PLAYER_FULL_SURVEY=1` set, and winning every layout, about eight minutes, only with `PLAYER_ALL_LAYOUTS=1`.

`npm run test:rooms` runs `tests/rooms`, Tapestry's own room checks (`tools/rooms/check.mjs` in the game) rebuilt here: all 29 rooms, the gems, the title screen, saving, the loom and the ending, one spec per part (`chapter-1.spec.ts` to `chapter-6.spec.ts`, `gems.spec.ts`, and so on). `probes.spec.ts` breaks the game on purpose to check that the probes notice, and `timing.spec.ts` pins the checks that depend on when they start. Like the player, they need a local build: clone [tapestry](https://github.com/jeffnyman/tapestry), run `npm ci` there, and start its dev server with `npx vite --port 5398 --strictPort`. Without it, these checks skip. To use another address, set `TAPESTRY_DEV_URL`. The game only gets time while a check is moving the wraith, and draws at its lowest quality; set `ROOMS_QUALITY=1` to draw at full quality.

`npm run test:experiments` runs the demonstrations in `tests/experiments`, which show why the checks are built the way they are. Some of them are expected to fail, and are marked that way, so a run that reports them as passed means they failed as predicted. They play the games in real time, so they take a few minutes.

`npm run test:report` opens the HTML report from the last run.

### Cypress

`npm run test:cypress` runs the checks in `cypress/e2e` in headless Chrome. `npx cypress open` opens the Cypress app, where you can pick a spec and watch it run. The Cypress checks read the same recordings, from `tests/fixtures`, as the Playwright ones.

`npm install` downloads the Cypress app as well as the package, because `package.json` approves Cypress's install script under `allowScripts`. That approval names a Cypress version, so upgrading Cypress means approving it again with `npm install-scripts approve cypress`.

### Both

`npm run typecheck` checks the TypeScript for both. The two tools have separate TypeScript configs, because their global names clash.

## License

**Automation Playground**, Examples of Automated Testing\
Copyright (C) 2026 [Jeff Nyman][owner]

[![GNU General Public License version 3](https://raw.githubusercontent.com/jeffnyman/automation-playground/main/assets/gplv3-127x51.png)][GNU General Public License]

> This program is free software: you can redistribute it and/or modify
> it under the terms of the [GNU General Public License] as published by
> the Free Software Foundation, either version 3 of the License, or
> (at your option) any later version.
>
> This program is distributed in the hope that it will be useful,
> but WITHOUT ANY WARRANTY; without even the implied warranty of
> MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
> [GNU General Public License] for more details.

[owner]: https://github.com/jeffnyman
[GNU General Public License]: https://www.gnu.org/licenses/gpl-3.0.en.html
