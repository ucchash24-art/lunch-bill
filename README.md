# Tsunami: Break the Deep

A 3D arcade surfing game for desktop and mobile browsers. Outrun a tsunami, smash head-on through incoming breakers, ride barrels, launch off mega swells and fight four sea monsters. TypeScript, Vite, Three.js and custom GLSL; every model, texture and sound is generated in code.

```
npm install
npm run dev      # play at http://localhost:5173 (also served on your local network, so a phone can open it)
npm run build    # type-check and build to dist/
npm test         # physics, scoring, collision and save tests
```

| | Keyboard | Controller | Touch |
|---|---|---|---|
| Steer | A D / arrows | Left stick | Drag |
| Jump / dive | Space / S | A / B | Swipe up / down |
| Boost | Hold Shift | Right trigger | Double tap |
| Spin / flip | Q / E | X / right bumper | Flick sideways / up |
| Break the Deep | F | Y | Two-finger tap |
| Pause | Esc | Menu | Pause button |

## Layout
- `src/world` sea height field (shared by GLSL and TypeScript), sky, ocean, tsunami, barrel, spray, obstacles
- `src/player` surf physics (no rendering) and the sculpted, skinned, IK-posed surfer (`sculpt.ts` meshes it at load)
- `src/bosses` boss base class, telegraphed hazards, and the four bosses
- `src/game` rules (`game.ts`), pacing (`director.ts`) and the level scripts as data (`script.ts`)
- `src/core` renderer, camera, input, audio, quality tiers, saves
- `docs/DESIGN.md` design decisions

`?manual` stops the game loop and exposes `window.game`, so automated tests can step time themselves.
