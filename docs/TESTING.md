# Testing

## Simulation tests: `npm test`

Runs the real `World` in Node: flight, combat, abilities, modes, AI, bosses, and full matches with no graphics.

## Browser tests: `npm run test:e2e [filter]`

Builds the game, serves `dist/`, and plays it in Chromium with real key, mouse and touch input. Any console error fails the scenario. Screenshots go to `tests/e2e/out/`. A filter runs only scenarios whose name contains it, for example `npm run test:e2e boss`.

The scenarios cover first launch, every menu button, each mode, all six arenas, all four bosses, pause and settings, key rebinding, phone gestures and rotation, the training ring, the flight course, all of flight school, and recovery from a damaged save.

The match scenarios play for a while and then end the match directly to check results and saving. Complete matches from start to finish are covered by the simulation tests and `npm run balance`.

Playwright must be available with a Chromium build. It is not a dependency of the project, so install it if your machine lacks it.

## Balance: `npm run balance [n]`

Plays AI against AI and prints win rates per fighter. Each figure is noisy at small `n`: with 6 matches per pairing, a fighter's duel rate can move by 10 to 15 points through chance alone.

## Not tested

- Real phones and tablets. Touch was tested in Chromium's phone emulation.
- Safari and Firefox.
- Frame rate on real graphics hardware. The test machine has no GPU.
- How the sound mix is heard by a person.
