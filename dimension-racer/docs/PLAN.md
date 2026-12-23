# Plan

## Architecture

    Rules/DimensionShiftRules.h   energy, cooldown, grace, late presses. No engine types
    UDimensionShiftComponent      on the car: runs the rules, sets the body's collision
    UDimensionWorldSubsystem      what the player sees; tells lighting, sound and effects
    UDimensionMemberComponent     on anything that exists in one dimension only

- **A shift changes the car, not the city.** Obstacles sit on a collision channel per dimension. Shifting changes four responses on one body, so its collision cost does not grow with the scene.
- **Obstacles and surfaces are separate channels.** Obstacles are ignored briefly after a shift, so arriving inside a truck is survivable. Surfaces are not, or the car would fall through an Echo road.
- **Both dimensions stay loaded nearby.** Streaming one in on demand cannot be instant. Shared geometry carries no component and costs nothing extra.
- **C++ owns rules; Blueprints own tuning, looks and sound**, through properties and events.

## Milestones

Each ends with a build, passing tests, and a play check on a real machine.

1. **Dimension switching** on a test map. *In progress.*
2. **Car feel**: Chaos vehicle, automatic throttle, flick to evade, boost, drift, chase camera. Greybox. Gate: input visible on the next frame, and it is fun on an empty road.
3. **Visual benchmark**: one 200 m street in both dimensions with production assets, rain and the transition effect. Gate: judged against the reference, at target frame rate on the target PC and phone.
4. **Traffic and near misses**
5. **Police pursuit**
6. **Alternate routes and set pieces**
7. **Scoring, progression, menus, audio**
8. **City build-out and release packaging**

2 and 3 can run side by side: one needs a programmer, the other needs assets.

## Performance targets (proposed, unmeasured)

| | PC | Android |
|---|---|---|
| Frame rate | 60 | 60 on recent high-end phones, 30 below |
| Lighting | Lumen, virtual shadow maps | Mostly baked, one moving light |
| Geometry | Nanite | Ordinary meshes with LODs |
| Reflections | Lumen | Captures; planar only where a wet road needs it |

Lumen and Nanite set the PC look. The Android version needs its own lighting and mesh LODs for the same scenes, so assets must be chosen with both in mind.

## Assets to source

None is in the project. Code cannot produce this quality: they must be bought, commissioned or licensed. Check each licence allows a shipped game on both platforms, and record it here.

| Needed for | Asset | Must have |
|---|---|---|
| 2 | Hero car | Rigged for Chaos (separate wheel bones), interior, LODs, no real brand without a licence |
| 3 | Modular city kit | PBR materials, LODs, enough parts for a street without visible repeats |
| 3 | Road kit | Wet and dry materials, kerbs, markings, barriers |
| 3 | Echo variant | Neon signs, light strips and façades that fit the same modules |
| 4-5 | Traffic and police cars | 5 or more bodies, low-cost wheels, LODs |
| 7 | Engine, tyre, siren and music audio | Engine loops across the rev range |

## Risks

1. **Wheels may not follow the body's collision.** Chaos wheels find the ground with their own traces, with their own responses. Echo-only roads need those to change on a shift too. Unproven, and the first thing to test in milestone 2.
2. **Realistic simulation against instant response.** Pure Chaos physics will not give a flick dodge. Proposal: Chaos handles suspension, contact and crashes, while a steering assist drives sideways motion.
3. **Hiding many actors at once can hitch.** Fine for a test map. If `DimensionShow` exceeds 1 ms, group members, or mask by material as the wave passes.
4. **Two dimensions double nearby memory.** Tightest on Android. Measure in milestone 3.

## Earlier work

`../project-shift` is a playable browser version of the same idea. Energy, cost and cooldown start from its values. It is a design reference only: its code and art are not used here.
