# Web duel: is the deflection fun on a phone?

```text
QUESTION:   Is reading an attack and flicking at the right moment fun on a Pixel 8?
CORE VERB:  Flick to deflect, then flick fast to cut him down.
THROWAWAY:  The page, drawing and sound, yes. The rules are the real ones, compiled from
            Source/Deathless/Public/Logic. This is not the Android game, and does not replace it.
KEEP IF:    You deflect on purpose within 30 s, and start another fight without being asked.
RETUNE IF:  It feels good but unfair: too early or too late, unreadable, too fast or slow.
KILL IF:    A clean deflect still feels flat after retuning.
RESULT:     Round 1, December 2026: retune. The player found the controls hard to understand,
            single swipes unreliable, and wanted more varied attacks and animation, characters
            with personality and a better setting. Slow swipes had been read as a guard.
            Round 2, December 2026: retune. Any drawing was performed when the finger lifted. It ran
            smoothly on the Pixel 8, but the moves did not feel nice and the controls were not intuitive.
            The player asked for flick-based combat.
            Round 3, December 2026: retune. The sword does follow the finger, but cuts did not feel strong.
            The player asked for airier motion, heavier impacts, impact frames, heavy sound, and left and
            right movement to evade and find better openings. An ordinary cut had measured about -34 dB
            above 250 Hz, almost silent on a phone; it is now about -18 dB.
            Round 4: footwork, impact frames, heavier hits and rebuilt sound. Waiting for a playtest.
```

| File | Holds |
|---|---|
| `bridge.cpp` | Connects the page to the real rules |
| `game.js` | Fight flow, input, camera, effects, practice |
| `fighters.js`, `poses.js` | Suzu and Kagero, and every key pose |
| `world.js` | Shrine, sky, weather |
| `sound.js` | All sound, synthesised |

`playtest.cjs win`, `lose` or `keys` plays a whole fight with real touch or key events.

Build with `./build.sh` (needs Emscripten), then serve `out/` on a local web server.
