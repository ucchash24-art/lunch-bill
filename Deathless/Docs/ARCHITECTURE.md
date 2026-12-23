# Architecture

**Updated:** 2026-12-23. Sections marked *planned* describe code that does not exist yet.

## The central rule

Gameplay decisions live in plain C++ under `Public/Logic`, with no Unreal types. Unreal classes feed them input and time, then act on the answer. Two reasons:

- Timing, variation and AI choice can be tested over thousands of simulated fights in seconds, at any frame rate, without opening the editor.
- Animation, sound and effects can only react to a decision. They can never become the thing that makes it.

```
devices → Input component → intent → Combat component → Logic (timing, combo, variation)
                                            │
                                            └→ combat event → animation, impact, audio, camera, UI
```

## What exists

| File (`Source/Deathless`) | Does |
|---|---|
| `Public/Logic/GestureRecognizer.h` | Pointer and stick motion to tap, hold and swipe |
| `Input/DeathlessInputComponent` | All devices to one `FDeathlessIntentEvent` stream |
| `Game/DeathlessPlayerController` | Owns the input component; prints intents on screen during M0 |
| `Game/DeathlessGameMode` | Default classes |

### Default controls

| Intent | Keyboard | Mouse | Gamepad |
|---|---|---|---|
| Up, down, left, right | WASD or arrows | Hold left button and flick | D-pad or right-stick flick |
| Attack | J | Left click | X or RB |
| Guard | K | Right button, or hold left | LB |

Input Actions are created in code for now, so the project starts without any binary asset. M1 replaces them with `IA_`/`IMC_` assets, which the rebinding menu needs.

## Planned systems

Class names follow Unreal's convention (`UDeathless…`).

| System | Owns | Milestone |
|---|---|---|
| `UDeathlessCombatTimingComponent` | Attack clock, input buffer, judging a deflection | M1 |
| `UDeathlessCombatComponent` | Combat state machine; the only place an exchange is resolved | M1 |
| `UDeathlessHealthComponent`, `UDeathlessPostureComponent` | Their own value and its events | M1 |
| `ADeathlessPlayerCharacter`, `ADeathlessEnemyCharacter` | Body and component wiring only | M1 |
| `UDeathlessVariationComponent` | Filters variants by context, weights the rest, penalises the last four used | M2 |
| `UDeathlessComboComponent` | Which follow-ups are legal from the current state | M2 |
| `UDeathlessAttackDirector` | Enemy pattern choice, memory and pacing | M2 |
| `UDeathlessImpactFeedbackSubsystem` | One combat event to sparks, hit-stop, camera, sound and UI together | M3 |
| `UDeathlessAudioComponent`, `UDeathlessCameraDirector` | Layered sound; framing | M3 |

Attacks, timing windows, variants, enemy behaviour and feedback are Primary Data Assets. Code holds no tuning numbers beyond defaults.

## Decisions

| ID | Decision | Why |
|---|---|---|
| A-1 | Intents carry two times, onset and recognised | A swipe takes time to become a swipe. Judging it on recognition would punish the player for our detection delay |
| A-2 | Swipes fire on crossing a distance, not on release | Waiting for release adds delay to every deflection |
| A-3 | Dedicated attack and guard buttons exist beside tap and hold | On one shared button a tap is only known on release and a hold only after 180 ms |
| A-4 | Combat time is a real-time clock, separate from world time | Hit-stop slows the world. It must not stretch a timing window |
| A-5 | Every variant of an action reaches its contact pose at the same moment | Otherwise a random choice of animation would change the timing the player learned |
| A-6 | The director commits to an attack at wind-up and never revises it | It may learn habits between attacks. It may not react to an input it has already seen |

## Open question for M1

**When does a late deflection count?** The brief's good window is ±160 ms. Input 160 ms *after* contact means the hit has already landed, so either every hit reaction waits 160 ms or the window cannot be symmetric. Proposed start: 160 ms early and 75 ms late, with the first 75 ms of an unblocked hit covered by contact hit-stop. To be decided by feel in M1.
