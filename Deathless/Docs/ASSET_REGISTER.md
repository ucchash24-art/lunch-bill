# Asset register

**The Unreal project contains no art, animation or audio.** The browser duel draws its fighters, shrine and sound in code (own work; three.js, MIT licence); they are for testing and are not final art. Every row is an asset still to be made or bought. Record the source and licence here when a file is added, before it is merged.

Quality: `none` → `placeholder` → `candidate` → `production`. Only a person reviewing the asset in the game can mark it `production`, after both an art review (fits the agreed direction) and a technical review (scale, rig, budget, contact data). The same reviews apply to anything made with AI, and its tool and terms go in the source and licence columns.

| Asset | Purpose | Source | Licence | Quality | Integrated | Remaining work |
|---|---|---|---|---|---|---|
| Grey-box fighters and arena | M1 and M2 | Engine shapes | Unreal EULA | none | no | Build in M1; delete by M5 |
| Art direction guide | Palette, line weight, shapes, material and pixel rules | Art director | own work | none | no | Comes first; every review uses it |
| Player: model | Hero body, face, clothing | Commission | to agree | none | no | Concept, sculpt, game mesh |
| Player: textures and materials | Cel-ready surfaces | Commission | to agree | none | no | After model |
| Player: rig | Skeleton, face, cloth | Commission | to agree | none | no | After model; shared skeleton |
| Ronin: model | First boss body, face, armour | Commission | to agree | none | no | Concept, sculpt, game mesh |
| Ronin: textures and materials | Cel-ready surfaces | Commission | to agree | none | no | After model |
| Ronin: rig | Skeleton, face, cloth | Commission | to agree | none | no | After model; shared skeleton |
| Two swords | Hero weapons | Commission | to agree | none | no | Model, materials, contact sockets |
| Combat animation | About 125 clips; see [the count](#animation-count) | Animator or motion capture with clean-up | to agree | none | no | See requirements below |
| Deathblows | 3 paired animations, included in the count | Same animator | to agree | none | no | Storyboard, animate, camera |
| Dojo or arena | First environment | Commission or licensed kit, then restyled | to agree | none | no | Concept, layout, dressing |
| Cel shading and outlines | Rendering style | In-house | own work | none | no | M5 |
| Sparks, trails, impact frames | Feedback | In-house, Niagara | own work | none | no | M3 rough, M5 final |
| Sword sound layers | Deflection signature | Recorded or licensed library | to agree | none | no | 5 layers, 6 or more variations each |
| Adaptive music | One track in layers | Composer | to agree | none | no | Tension, exchange, break, resolution |
| Interface font and icons | HUD and menus | Licensed font | to agree | none | no | M7 |

## Animation count

A first estimate at three variants for the actions players repeat most, the low end of the 3 to 5 target. It replaces the earlier guess of 60 to 90. **Delivered so far: 0.**

| Player | Clips | | Ronin | Clips |
|---|---|---|---|---|
| Deflections: 4 directions × perfect and good × 3 | 24 | | Attacks across all families | 18 |
| Evades: 4 directions × 3 | 12 | | Movement and stances | 8 |
| Movement and stances | 8 | | Deflects and guards | 6 |
| Combo transitions | 6 | | Transitions | 6 |
| Basic attacks | 5 | | Hit reactions | 5 |
| Counters | 4 | | Staggers | 4 |
| Guard | 4 | | Deathblows, his half | 3 |
| Hit reactions | 4 | | Phase changes | 2 |
| Staggers | 3 | | | |
| Deathblows, player's half | 3 | | | |
| **Total** | **73** | | **Total** | **52** |

A variant counts only if the body or blade takes a different path. Mirrored, recoloured, retimed or re-filmed copies do not count. If the budget falls short, cut directions or families here in the open; do not pad the number.

## Requirements for both platforms

- One source model and one animation set. Android uses lower detail levels and smaller textures of the same assets, never separate ones.
- Triangle, bone, material and texture budgets for the Pixel 8 are measured with a test character before the final one is commissioned.
- The silhouette, face and blade must read at phone size.

## Requirements for combat animation

- 60 FPS source on one shared humanoid skeleton, with the sword on its own bone.
- Each clip marks its contact frame. All variants of an action must be able to meet at the same contact time.
- Each clip records its entry and exit data: planted foot, blade position, facing, and the distance range it works at.
- Clips start and end on agreed stance poses, so any legal pair can blend.
- Paired actions such as deathblows are authored together for both fighters.

## Where generated assets fit

This workspace is connected to services that offer 3D, image, sound and music generation. None has been tried for this game, and using them may cost credits. Sensible uses are concept images, a mood board, and temporary sounds in M3. They are not planned for final characters or sword animation, where consistency and exact contact matter most.
