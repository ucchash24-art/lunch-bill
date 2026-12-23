# Roadmap

A milestone closes when its *done when* has been demonstrated in the running game. Written code does not close it. There are no dates, because progress depends on when an Unreal machine and the art production become available.

| | Milestone | Done when |
|---|---|---|
| **M0** | Foundation | `verify.ps1` passes, and all controls in [Architecture](ARCHITECTURE.md) print the right intent in the running project |
| **M1** | Core combat, grey boxes | A player can win and lose a fight against one enemy using deflect, guard, evade and counter, and can say why each hit landed |
| **M2** | Variation | 10,000 simulated exchanges give no illegal transition and no back-to-back repeat where another variant was legal; testers notice the variety unprompted |
| **M3** | Combat feel | Someone who has not seen the game chooses to fight again. **Nothing after this starts until it passes** |
| **M4** | The Ronin | Three phases that play differently, deathblow, defeat and instant rematch |
| **M5** | Visual production | One finished arena with finished characters, judged against the agreed art direction in motion |
| **M6** | Audio production | Layered deflection sound with no audible repeat in a full fight; music follows combat state |
| **M7** | Game systems | Menus, training, rankings, rebinding, settings and saves survive a restart |
| **M8** | QA and release | A packaged Windows build holds 60 FPS on the minimum PC |

Art direction and finding an animator should start alongside M1, because both have long lead times. Final assets wait for M3 to pass.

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

## First playable (M1)

A flat arena with two capsule-and-blade stand-ins and a side-angle camera. One enemy has five attacks: overhead, left and right slash, low sweep, and a delayed overhead. The player has four-way deflect, guard, evade, attack and counter, with health, posture, win, lose and instant restart. A debug overlay shows each judgement in milliseconds, early or late. It will look like boxes on purpose: if the exchange is not tense with boxes, art will not save it.
