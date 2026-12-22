# Design notes

## Shape of the code

    src/sim      the game itself: no graphics, no DOM, deterministic from a seed
    src/render   draws a World; reads it, never changes it
    src/audio    synthesises every sound from World state and events
    src/ui       menus and HUD, plain DOM
    src/core     input, save data, quality tiers
    src/main.ts  states, time scale, and what each event feels like

`World.step(dt)` advances everything and pushes events such as `near`, `shift` or `escape`. The renderer, the sound and the HUD each react to the same list. Because the simulation runs alone, tests can drive thousands of metres in seconds: a sharp and a slow autopilot check that the road is always passable and that an ordinary player lasts a reasonable time.

## The road

The simulation is a straight strip: distance `s` and offset `x`. Bends and hills are applied in the vertex shader, so collision is a comparison of boxes and never disagrees with a curve. The minimap integrates the same curve function.

The director places set pieces with a guaranteed way through, given the player's speed and energy. Some ways through are lanes, some are only in the other world.

## Two worlds

Every entity has a mask: Present, Echo or both. A shift flips one number in the simulation. In the shaders, a sphere of light expands from the car and each pixel picks its world by which side of the sphere it is on, so for a third of a second both are really on screen. Things solid only on the other side draw as a dithered outline.

## Picture

Drawn at HDR, then bloom, sideways lens streaks, radial speed blur, the shift shock wave, tone curve and a separate colour grade for each world. By day one sun casts a shadow map. By night the wet road mirrors the city through a planar reflection. Only one of the two runs at a time. The two worlds' scenery is instanced; expect about 110 to 170 draw calls. Resolution steps down by itself if frames run long.

## Feel

- Input acts on the frame it arrives. A swipe counts once it has travelled far enough, not when the finger lifts.
- Slow motion is short and only for things the player did: 0.13 s on a shift, up to 0.34 s on a perfect one.
- Music keeps tempo and harmony across a shift; only the instruments change.
- First run: five prompts, each cleared by doing the thing. Time almost stops at the first wall until the player shifts.
- Camera shake and flashing lights can be turned off. Reduced-motion settings are respected in the interface.
