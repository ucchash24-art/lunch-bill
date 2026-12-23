# Roadmap

A milestone closes when its *done when* has been demonstrated in the running game. Written code does not close it. There are no dates, because progress depends on when an Unreal machine and the art production become available.

Order of work: core combat, then the high-fidelity PC version, with touch designed throughout. Android is optimised after PC quality is proven, but it runs on a Pixel 8 from M1, because touch feel and phone latency are too risky to discover late.

| | Milestone | Done when |
|---|---|---|
| **M0** | Foundation | `verify.ps1` passes, and all controls in [Architecture](ARCHITECTURE.md) print the right intent in the running project |
| **M1** | Core combat, grey boxes | A player can win and lose a fight against one enemy using deflect, guard, evade and counter, and can say why each hit landed. Analytics records every fight. The same build runs on a Pixel 8 and can be won with touch |
| **M2** | Variation | The [variation simulation](TESTING.md#variation-from-m2) passes, the director's pacing varies between fights, and testers notice the variety unprompted |
| **M3** | Combat feel | Someone who has not seen the game chooses to fight again. **Nothing after this starts until it passes**, on PC and by touch |
| **M4** | The Ronin | Three phases that play differently, deathblow, defeat, instant rematch, and [the first 30 seconds](#the-first-30-seconds) |
| **M5** | Visual production | One finished arena with finished characters, judged against the agreed art direction in motion, on PC first, then recognisably the same on the Pixel 8 |
| **M6** | Audio production | Layered deflection sound with no audible repeat in a full fight; music follows combat state |
| **M7** | Game systems | Menus, training, rankings, rebinding, settings and saves survive a restart |
| **M8** | QA and release | A packaged Windows build holds 60 FPS on the minimum PC and 120 FPS on the target PC, an Android build holds its agreed frame rate on a Pixel 8 through 30 minutes of play, and the [final quality gate](TESTING.md#final-quality-gate) is signed off |

Art direction and finding an animator should start alongside M1, because both have long lead times. Final assets wait for M3 to pass.

## The first 30 seconds

No title crawl and no tutorial screen. The fight teaches the controls. Built in grey boxes in M3 and finished in M4.

| About | The player | Learns |
|---|---|---|
| 0 to 4 s | Sees the Ronin draw, in silhouette, already in control | Who this is |
| 4 to 9 s | Gets one slow overhead with a single prompt | Read the blade, answer its direction |
| 9 to 12 s | Lands the deflection; full impact feedback | This is the feeling to chase |
| 12 to 16 s | Has a clear opening to counter | Defence creates attack |
| 16 to 22 s | Faces a low sweep, which needs a different answer | One response is not enough |
| 22 to 30 s | Faces a three-hit exchange with no prompts | They can already do this |

A miss repeats that beat inside the fight with a slower wind-up. It never stops for a message.

## M0 checklist

- [x] Workspace, engine and tools inspected
- [x] Project, targets, module and config written
- [x] Git LFS rules for binary assets
- [x] Gesture recognition written and tested without the engine
- [x] Enhanced Input component written
- [x] Planning documents
- [ ] Unreal editor target compiles
- [ ] Automation tests pass in Unreal
- [ ] Project launches
- [ ] Keyboard, mouse and gamepad checked by hand

## M1 progress

- [x] Timing, deflection, guard, posture and exchange rules, tested without the engine
- [x] Touch gesture rules, tested without the engine
- [x] Evade, attack, counter and player combat state rules, tested without the engine
- [x] Enemy attack patterns, the five M1 attacks and a full three-phase duel, tested without the engine
- [x] First browser feel test on the Pixel 8: retune. Controls unclear, slow swipes ignored, more variety and better art wanted
- [x] Flick combat with flurries and finishers, seals and six more attacks, tested without the engine
- [ ] Second browser feel test on the Pixel 8 (`Prototypes/WebDuel`); does not replace the Unreal test
- [ ] Unreal input component moved to `StrokeInput.h`
- [ ] Unreal combat component, fighters, enemy attacks and debug overlay
- [ ] Playable on PC
- [ ] Playable by touch on a Pixel 8

## First playable (M1)

A flat arena with two capsule-and-blade stand-ins and a side-angle camera. One enemy has five attacks: overhead, left and right slash, low sweep, and a delayed overhead. The player has four-way deflect, guard, evade, attack and counter, with health, posture, win, lose and instant restart. A debug overlay shows each judgement in milliseconds, early or late. It will look like boxes on purpose: if the exchange is not tense with boxes, art will not save it.
