# Skybreak: Zero Gravity

A single-player 3D aerial action game for the browser. You never stop flying: you flick to redirect, dodge at the last moment, and fight AI pilots and four bosses across six open-air arenas. It plays with a keyboard and mouse or with touch.

It is a static site. There is no server, no account and no tracking, and progress is saved in the browser.

## Run it

Needs Node 22 or newer.

```bash
npm install
npm run dev        # http://localhost:5173, also reachable from a phone on the same network
```

## Build it

```bash
npm run build      # type-checks, then writes dist/
npm run preview    # serves dist/ locally
```

Upload `dist/` to any static host. Paths are relative, so it also works from a subfolder. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Controls

| Action | Keyboard and mouse | Touch |
| --- | --- | --- |
| Turn | Tap WASD or arrows to flick, hold to carve | Swipe, or keep dragging to carve |
| Reverse | Double-tap a direction | Swipe twice the same way |
| Evade, hold to boost | Space | Double-tap, or the chevrons |
| Attack | Left mouse button or J | Sword button |
| Lock a target | Right mouse button | Tap the opponent |
| Specials | Q and E | Special buttons |
| Ultimate | F | Ultimate button |
| Defend | Shift | Shield button |
| Pause | Esc | Pause button |

Every key can be changed in Settings, and the buttons on screen work with a mouse too.

## What is in it

- Eight fighters with their own sculpt, attacks, defence, two specials, ultimate and passive
- Team Elimination, Zone Control, Core Assault, Solo Duel, Free-for-All and Boss Challenge, all against AI on four difficulty levels
- Flight school, a timed flight course and a free training ring
- Levels, mastery, unlocks, achievements, daily and weekly challenges, records and a ladder against AI that improves as you climb

## Commands

| Command | Purpose |
| --- | --- |
| `npm test` | Simulation tests |
| `npm run test:e2e [filter]` | Builds, then plays the game in Chromium |
| `npm run balance [n]` | AI-against-AI win rates |
| `npx tsx tools/course.ts` | Simulated pilots on the flight course |
| `npm run bake [name]` | Rebuilds the character models |

More detail: [architecture](docs/ARCHITECTURE.md), [testing](docs/TESTING.md), [checklist](docs/CHECKLIST.md).
