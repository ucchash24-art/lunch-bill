# Architecture

## The split

`src/game/world.ts` is the whole game with no graphics: a fixed 60 Hz simulation that takes inputs and emits events. It never imports Three.js or touches the page. Rendering, sound and the HUD read its state and react to its events. This is why the tests and the balance tool can play thousands of real matches in Node.

```
Controls -> Session -> World.step() -> events -> MatchScene, HUD, CombatAudio
                          ^
                        Brain (AI presses the same buttons)
```

| Folder | Holds |
| --- | --- |
| `core` | Maths, constants, name cleaning |
| `movement` | The flight model |
| `combat`, `abilities`, `projectiles` | Attacks, damage, defence, specials |
| `characters` | Fighter data, rig, procedural animation, skins |
| `ai`, `bosses` | Pilots and boss patterns |
| `arenas` | Arena shapes, spawn points, hazards |
| `game` | World, modes, match runtime, training |
| `engine`, `effects`, `shaders`, `camera` | Drawing |
| `audio` | Synthesised sound and music |
| `ui`, `controls`, `player` | Screens, HUD, input, targeting |
| `progression`, `storage` | Rewards and saves |

## Conventions

Yaw 0 faces -Z and positive yaw turns right. Positive pitch climbs. Three.js rotation is therefore `-yaw`.

## Collision

Arenas are made of signed distance shapes in a hash grid (`arenas/sdf.ts`), and the visible geometry comes from the same shapes. Flight needs only "how far is the nearest wall and which way does it face", which a distance field answers directly. A general physics engine would add a large download for features the game does not use.

## Models

Characters are sculpted in code (`tools/sculpt`), turned into meshes, given skin weights, ambient occlusion and edge wear, and written to `public/models/*.skb` at two levels of detail. `tools/sculpt/kit.ts` writes the format and `src/engine/model.ts` reads it.

## Slow motion and hit-stop

These scale how fast ticks are requested, never the length of a tick, so results do not depend on the visual settings.

`effects/impact.ts` decides how heavy a hit feels: freeze, shake, camera kick, zoom, body recoil and vibration all come from one table keyed on damage. Hits under 40 never freeze the game. `HitStop` is the only owner of the freeze, so overlapping hits share one and cannot add up.

## Camera

`ChaseCam` applies everything that moves the lens (lag, kicks) before a final push out of walls, so it never ends up inside geometry. View swing is capped by `MAX_TURN`: lower is smoother, higher keeps a locked target on screen more of the time. The camera cuts on respawn instead of swinging across the arena. When a wall forces it close, the fighter fades.

## Input devices

`Controls` holds the state the simulation samples. Keyboard, mouse and touch write to it directly, and `controls/gamepad.ts` polls the gamepad once a frame and feeds in the same presses, flicks and steering. `Controls.device` is the last device used, and on-screen prompts follow it.

## Duel tuning

Fighters are balanced for teams. In Solo Duel `DUEL_EDGE` in `characters/roster.ts` adjusts damage a little, and the fighter's profile tells the player.

## Gate guidance

A flick is a fixed 52 degree turn. In flight school and on the course, a flick that lands near the next gate's direction settles on it (`Gates.guide`).

## Saves

Saves go to IndexedDB with a previous copy kept beside the current one. Every field is checked when loading, so a damaged or edited save cannot crash the game. Since everything is local, a determined player can edit their own progress. There is nobody else for that to affect.

## Online play

An earlier version had an online mode with its own server. It was removed when the game became single-player. The last commit that contains it is the parent of the commit titled "Make the game single-player".
