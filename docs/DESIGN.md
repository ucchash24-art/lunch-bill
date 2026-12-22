# Design

One idea: the ride itself has to feel good. Anything that interrupts it is out.

## The sea is one skin (`src/sea`)
- The ocean is addressed by `(u, z)`. `u` follows the surface across the great wave, even where it overhangs; `z` runs along it. `profile.ts` holds five hand-drawn cross-sections (swell, open face, thrown lip, closed barrel, white water) baked into one table, and the position along the wave picks the stage. The lip, barrel and shoulder are therefore one continuous mesh.
- `Sea.point` (physics) and the GLSL `seaAt` (graphics) compute the same surface. Change one and you must change the other.
- `water.ts` shades it: sky reflection, sun glitter, light absorbed by water depth so thin crests glow, foam, shade from the wave, the rider's shadow and the wake (`trail.ts`). Reflections are tinted so the sea stays blue under every sky.
- `sky.ts` bakes atmosphere and volumetric clouds to a map, in slices, so the next sky forms unnoticed and fades in.

## The ride (`src/ride`)
- `rider.ts`: input is smoothed into a heading, never applied directly. Dropping gains speed, climbing spends it, linked turns add a little. With hands off, the board finds its own line.
- `session.ts`: open, rise, wave, fade. While on the wave the breaking point moves closer and further away, which makes barrel sections; stalling pulls it in. There is no fail state.
- `camera.ts`: critically damped springs with lead, a floor so it never enters the water, and a rule that keeps the surfer framed at any aspect ratio.

`tests/ride.test.ts` guards the feel: peak camera acceleration, board rotation speed, framing on wide and upright screens, camera never under water, and the same ride at 30 and 144 fps.

## Quality (`src/core/quality.ts`)
Resolution adapts first, then the preset drops if frames are still slow.
