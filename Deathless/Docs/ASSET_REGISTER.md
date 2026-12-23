# Asset register

**The project contains no art, animation or audio.** Every row is an asset still to be made or bought. Record the source and licence here when a file is added, before it is merged.

Quality: `none` → `placeholder` → `candidate` → `production`. Only a person reviewing the asset in the game can mark it `production`.

| Asset | Purpose | Source | Licence | Quality | Integrated | Remaining work |
|---|---|---|---|---|---|---|
| Grey-box fighters and arena | M1 and M2 | Engine shapes | Unreal EULA | none | no | Build in M1; delete by M5 |
| Player character | Hero model and rig | Commission | to agree | none | no | Concept, model, face, cloth, rig |
| The Ronin | First boss | Commission | to agree | none | no | Concept, model, face, cloth, rig |
| Two swords | Hero weapons | Commission | to agree | none | no | Model, materials, contact sockets |
| Combat animation | About 60 to 90 clips at first estimate | Animator or motion capture with clean-up | to agree | none | no | See requirements below |
| Deathblows | At least 2 paired animations | Same animator | to agree | none | no | Storyboard, animate, camera |
| Dojo or arena | First environment | Commission or licensed kit, then restyled | to agree | none | no | Concept, layout, dressing |
| Cel shading and outlines | Rendering style | In-house | own work | none | no | M5 |
| Sparks, trails, impact frames | Feedback | In-house, Niagara | own work | none | no | M3 rough, M5 final |
| Sword sound layers | Deflection signature | Recorded or licensed library | to agree | none | no | 5 layers, 6 or more variations each |
| Adaptive music | One track in layers | Composer | to agree | none | no | Tension, exchange, break, resolution |
| Interface font and icons | HUD and menus | Licensed font | to agree | none | no | M7 |

## Requirements for combat animation

- 60 FPS source on one shared humanoid skeleton, with the sword on its own bone.
- Each clip marks its contact frame. All variants of an action must be able to meet at the same contact time.
- Clips start and end on agreed stance poses, so any legal pair can blend.
- Paired actions such as deathblows are authored together for both fighters.

## Where generated assets fit

This workspace is connected to services that offer 3D, image, sound and music generation. None has been tried for this game, and using them may cost credits. Sensible uses are concept images, a mood board, and temporary sounds in M3. They are not planned for final characters or sword animation, where consistency and exact contact matter most.
