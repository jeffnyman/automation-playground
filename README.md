# Automation Playground

This repo will demonstrate the use of automated testing techniques.

## The games under test

The tests run against the deployed versions of three browser games:

| Game | Site | How the tests see into it |
| --- | --- | --- |
| Adventure Uncartridged | https://jeffnyman.github.io/adventure-uncartridged/ | Its `?replay=` playback mode and the room color it sets on `<body>` |
| Gauntlet Reforged | https://jeffnyman.github.io/gauntlet-reforged/ | The game's own objects, exposed as `window.game` |
| Improbable Mission | https://jeffnyman.github.io/improbable-mission/ | The DOM around the game, `localStorage`, and the canvas pixels |

## Running the tests

```sh
npm install
npx playwright install chromium
npm test
```

`npm test` runs the checks in `tests/checks`: what the games should do.

`npm run test:experiments` runs the demonstrations in `tests/experiments`, which show why the checks are built the way they are. Some of them are expected to fail, and are marked that way, so a run that reports them as passed means they failed as predicted. They play the games in real time, so they take a few minutes.

`npm run test:report` opens the HTML report from the last run, and `npm run typecheck` checks the TypeScript.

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
