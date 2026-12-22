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

| Action | Keyboard and mouse | Touch | Gamepad (Xbox names) |
| --- | --- | --- | --- |
| Turn | Tap WASD or arrows to flick, hold to carve | Swipe, or keep dragging to carve | Snap the left stick or directional pad to flick, hold to carve |
| Reverse | Double-tap a direction | Swipe twice the same way | Snap twice the same way |
| Evade, hold to boost | Space | Double-tap, or the chevrons | A |
| Attack | Left mouse button or J | Sword button | X |
| Lock a target | Right mouse button | Tap the opponent | LT |
| Specials | Q and E | Special buttons | LB and RB |
| Ultimate | F | Ultimate button | Y |
| Defend | Shift | Shield button | B |
| Pause | Esc | Pause button | Menu |

After a swipe, keep the finger down and lean it like a stick to carve. The menus work with a gamepad too: the stick moves, A selects, B goes back.

Every key and gamepad button can be changed in Settings, and the buttons on screen work with a mouse too.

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
