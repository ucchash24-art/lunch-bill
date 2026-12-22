# TSUNAMI: BREAK THE DEEP - design

**Intent:** a no-install browser game that hooks people within seconds. The ocean is the main character.

## Approved decisions
- **Wave position:** the tsunami *chases from behind*. Alternatives considered: riding its face side-on (prettiest, but no room for
  obstacles/bosses and hard on touch) and launching over waves ahead (big air, no sense of pursuit). Swells ahead still act as ramps.
- **Losing:** a clip makes you stumble and the wave surges closer; a second hit while it is close, or a head-on crash, wipes you out.
  Retry takes under a second.
- **Special - "Break the Deep":** shockwave charged by tricks and near misses. Smashes obstacles, damages bosses.
- **Bosses:** ahead or alongside. Dodge, then use the shockwave or jump into the glowing weak point.
- **Look:** realistic water and light, slightly stylised shapes; sunset into black storm; teal light through crests.
- **Art and audio:** generated in code, so no licensing questions and a small download.

## Builder's calls
- The wave is a horseshoe: its flanks run ahead of the player so it is on screen even though it chases from behind.
- The player stays at z = 0 and the world scrolls (no float drift). Forward is -Z.
- The sea is a height field evaluated identically in GLSL and TypeScript, so gameplay and picture always agree.
- Boss telegraphs are drawn by the ocean shader, so they follow the waves.

## Milestones
1. Ocean, surfer, camera, controls, spray, responsive rendering
2. Endless mode: obstacles, scoring, combos, near misses, barrel, mega swell, audio, menus, saves
3. Kraken  4. Leviathan, Storm King, The Abyss  5. Boss Rush, Expedition, cosmetics  6. Optimisation and polish

## Revision 2: head-on waves
- The tsunami still chases from behind, but the sea now runs at the player. Curling breakers roll in head-on every few seconds; they are never fatal. Boost smashes through, a late jump launches off the lip, a dive slips under, and riding in flat punches through at the cost of speed.
- A hit is sold by several things at once: a torn hole in the wall, crown splashes, hit-stop, a camera punch, water on the lens, sound and rumble.
- Water is blue in every mood. Skies carry the mood instead.
- Controls: velocity-based steering with fast reversal, newest key wins, jump buffering and coyote time, variable jump height, tricks from the water, controller support.
- The surfer is one sculpted, skinned mesh with springs for weight, instead of separate limbs.
