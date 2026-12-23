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

## Two platforms, one game

Windows is the visual reference. Android ships the same game, never a cut-down version.

| Shared, with no platform checks | Different by platform |
|---|---|
| Everything in `Public/Logic`, combat, enemy AI, director, combos | How gestures are read (`Input/`) and on-screen prompts |
| Attack, timing, variation and difficulty data | Input latency offset, set per device |
| Animation choice, contact times, progression, saves | Graphics presets, texture sizes, model detail, effect density |

Rules that keep it that way:

- Gameplay code never asks which platform it is on. A difference must be a setting or data.
- Rendering features may vary; outlines, tones, silhouettes and telegraphs may not disappear.
- No look depends on Lumen, Nanite or Virtual Shadow Maps. Treat them as PC extras until a Pixel 8 test shows otherwise.

## What exists

| File (`Source/Deathless`) | Does |
|---|---|
| `Public/Logic/GestureRecognizer.h` | Pointer and stick motion to tap, hold and swipe |
| `Public/Logic/TouchGestures.h` | Several fingers to the same gestures, with one shared guard |
| `Public/Logic/StrokeInput.h` | Any drawing to a list of cuts and spins, with its power. **Replaces the two above**; Unreal's input component has not moved to it yet |
| `Public/Logic/DeflectTiming.h` | Grades an input as perfect, good, early or late |
| `Public/Logic/DefenseResolver.h` | Ends each incoming attack as deflected, evaded, guarded or hit, with the reason |
| `Public/Logic/Posture.h` | Posture build-up, recovery and break |
| `Public/Logic/Exchange.h` | What each result costs both fighters |
| `Public/Logic/Strike.h` | How long each strike takes and what it does to the enemy |
| `Public/Logic/EnemyDirector.h` | The eleven attacks, the Ronin's 27 patterns, and how he picks the next one |
| `Public/Logic/Duel.h` | A whole fight: three phases, enemy posture, openings, interrupts and deathblows |
| `Prototypes/WebDuel` | Throwaway browser version of the fight, running these same rules, for feel tests on a phone |
| `Public/Logic/PlayerCombat.h` | The player's combat state. Unreal feeds it inputs and gets back an ordered list of events |
| `Input/DeathlessInputComponent` | All devices to one `FDeathlessIntentEvent` stream |
| `Game/DeathlessPlayerController` | Owns the input component; prints intents on screen during M0 |
| `Game/DeathlessGameMode` | Default classes |

### Default controls

| Intent | Keyboard | Mouse | Gamepad |
|---|---|---|---|
| Up, down, left, right | WASD or arrows | Hold left button and flick | D-pad or right-stick flick |
| Attack | J | Left click | X or RB |
| Guard | K | Right button, or hold left | LB |

### Touch layout

Landscape, two thumbs, no virtual joystick. It mirrors for left-handed players.

| Where | Action | Intent |
|---|---|---|
| Guard side (outer 35% of the screen) | Touch | Guard at once, until lifted |
| Rest of the screen | Tap | Attack |
| Rest of the screen | Hold | Guard, after 180 ms |
| Anywhere | Flick | Up, down, left, right |

The first Pixel 8 playtest found this hard to understand and slow lines were ignored, so the browser duel now uses drawing instead. The table stays until Unreal's input component follows.

### Flicks (built, in the browser duel)

**Every flick is a cut, performed while the finger is still moving.** It lands 0.09 to 0.11 s later, at the exact angle of the finger.

| The finger | The sword |
|---|---|
| Flicks, or turns a corner without lifting | Cuts |
| Flicks again within about a third of a second | The next cut of a flurry; the fifth is a finisher |
| Flicks faster | The same cut, stronger |
| Goes round in a loop | A spin that turns aside whatever lands during it, then rests 2.5 s |
| Taps | A quick cut that never tries to defend |
| Stays still | Guards |

- **Defence.** Near a blow, a flick defends. Towards the blade is a perfect deflect. The wrong way still deflects if it is the first try and closely timed, but earns nothing. Red attacks must be read.
- **Openings.** After a perfect deflect or evade, the whole flurry counts as the counter or punish, and he gives ground until it ends. An attack he has already begun is never changed.
- **Unearned flicks** do little damage and recover more slowly. Random mashing won 6 of 280 test fights; a player who reads him won 20 of 20.
- **Seals.** He paints a shape in the air. Four flicks, any time after he starts painting, cut it apart and open a counter.
- **Animation.** The blade travels one continuous circle in the plane of the flick, so cuts flow into each other. Hit-stop never delays a new flick.

### Footwork (built, in the browser duel)

**One thumb cuts, the other moves.** A flick with the foot thumb is a step. It never cuts or guards, so it can rest on the glass. In landscape the foot side is the outer 40% of the screen; a setting swaps the thumbs. On a keyboard, WASD steps and the arrows cut.

- **Dodging.** Step to either side of an overhead, thrust or leap. Step away from the side a slash comes from. Sweeps and draw cuts are too wide. The timing is the same as any evade. After a wrong step the sword can still save you.
- **His open side.** He keeps you in front of him until 0.32 s before a blow lands. Then his feet are planted until he recovers or aims the next blow. Step in that time and you are beside him: his guard does not count, an ordinary cut does double damage, and a counter or punish does 35% more.
- **Limits.** Steps are at least 0.28 s apart. A step can cut short the recovery of a cut that has landed, but not of a finisher.
- **Sideways flicks no longer move the feet.** At an overhead they are a badly aimed parry.

Stepping and cutting at random won 11 of 1,200 test fights. A player who steps past what he can and deflects the rest won 20 of 20.

### Impact (browser duel)

Hits have four levels: quick cut, strong cut, opening blow and finisher. Each sets its own pause (0.045 to 0.16 s), shake, knockback, vibration and sound. The two heaviest also show one or two frames of pure ink and paper. Those are spaced to stay within three flashes a second, and the Flashes setting turns them off. It starts off when the device asks for reduced motion.

`ReadDrawing`, which performed whole drawings when the finger lifted, is still in `StrokeInput.h` with its tests, but the duel no longer uses it. The second phone playtest found it unintuitive.

Input Actions are created in code for now, so the project starts without any binary asset. M1 replaces them with `IA_`/`IMC_` assets, which the rebinding menu needs.

## Defence rules (built)

- **Input is judged on when the hand moved**, and the result lands when the blades meet, or at the press if that is later.
- **Pressing too early** locks deflection for 250 ms, and each press during it restarts the lock. Only the first try at an attack can be perfect, so mashing gets hit and steady tapping earns no counter.
- **A wrong direction** is a hit, even while guarding. It does not affect the next attack.
- **Guard** must be up at contact. It stops damage but takes full posture pressure. Some attacks cannot be guarded.
- **Every mistake is named**: early, late (with milliseconds), wrong direction, unguardable, or no answer.
- **Posture** starts recovering after 1 s, slower when wounded, faster when guarding. A deflect can never break your own posture.

### One flick, three meanings

Each enemy attack names the direction that deflects it and the directions that evade it. Proposed families for M1:

| Attack | Deflect | Evade | Wrong |
|---|---|---|---|
| Overhead | Up | Left or right: side-step | Down |
| Slash from the right | Right | Down: duck | Left, up |
| Slash from the left | Left | Down: duck | Right, up |
| Low sweep | Down | Up: jump | Left, right |
| Thrust, cannot be guarded | Up | Left or right: side-step | Down |
| Falling diagonal | Its side, or up | The other side | Down |
| Rising diagonal, from the right | Right, or down | Left | Up |
| Leaping smash, cannot be guarded | Up | Left or right | Down |
| Draw cut from stillness | Right | Down: duck | Left, up |
| Seal, cannot be guarded | The same shape, or any tier 4 drawing | None | Anything weaker |

With no attack within 400 ms, a flick is an attack in that direction.

### Deflect or evade

| | Deflect | Evade |
|---|---|---|
| Timing | 160 ms early to 75 ms late | 220 ms early, never late |
| Afterwards | Ready at once | Cannot defend for 280 ms, so a fast second hit lands |
| Perfect opens | **Counter**, for 600 ms: fast, heavy posture damage, gets through a guard, interrupts a wind-up | **Punish**, for 500 ms: heavy health damage |
| Good at | Fast combinations, breaking posture | Attacks that cannot be guarded, wearing down health |

## Attack rules (built)

- **A tap picks the best strike available**: deathblow, then counter or punish, then a plain attack. An opening is used once.
- **Commitment is real.** An attack can become a defence in its first 80 ms. After that you cannot defend until it finishes at 380 ms, but pressing early counts if the sword is back by contact.
- **Early taps are remembered** for 250 ms, one at a time. A tap during a deflect waits for the blades to meet, then becomes the counter.
- **Being hit** stops your attack and blocks new ones for 350 ms. It never blocks defending the next blow.
- **Hitting a guarding enemy** does no health damage and little posture damage. Attacking blindly loses.

## Simulated balance

One plain attack every 1.2 s, against 100 posture:

| Player only does | Enemy posture breaks on attack | Player posture breaks on attack | Health lost in 40 attacks |
|---|---|---|---|
| Perfect deflects | 4 | never | 0 |
| Good deflects | 13 | never | 0 |
| Guard | never | 6 | 0 |
| Nothing | never | 13 | 800 |

Whole duels of 90 s against a scripted enemy with mixed attacks and two-hit combinations, using the Ronin's starting values of 300 health and 300 posture:

| Player | Enemy posture breaks | Enemy health gone |
|---|---|---|
| Deflects and counters | 7.9 s | 48.8 s |
| Only deflects | 15.2 s | never |
| Evades and punishes | never | 18.6 s |
| Holds guard | never | never; player dies |
| Any steady mashing rhythm, 50 ms to 1.2 s | never | never; player dies |

With only 100 posture, some mashing rhythms broke the enemy before the player died. **Bosses need a posture pool of about 300 or more.**

The skilled rows assume a player who never misses, so real fights will be far longer. These are starting numbers to argue with, not a verdict on how it feels.

## Planned systems

Class names follow Unreal's convention (`UDeathless…`).

| System | Owns | Milestone |
|---|---|---|
| `UDeathlessCombatTimingComponent` | Attack clock, input buffer, judging a deflection | M1 |
| `UDeathlessCombatComponent` | Combat state machine; the only place an exchange is resolved | M1 |
| `UDeathlessHealthComponent`, `UDeathlessPostureComponent` | Their own value and its events | M1 |
| `ADeathlessPlayerCharacter`, `ADeathlessEnemyCharacter` | Body and component wiring only | M1 |
| `UDeathlessVariationComponent` | Chooses an animation variant; see [Choosing a variant](#choosing-a-variant-planned) | M2 |
| `UDeathlessComboComponent` | Which follow-ups are legal from the current state | M2 |
| `UDeathlessAttackDirector` | Enemy pattern choice, memory and pacing; see [Pacing a fight](#pacing-a-fight-planned) | M2 |
| `UDeathlessCombatAnalytics` | Developer builds only. Records every combat event for the reports in [Testing](TESTING.md#combat-analytics-from-m1) | M1 |
| `UDeathlessImpactFeedbackSubsystem` | One combat event to sparks, hit-stop, camera, sound and UI together | M3 |
| `UDeathlessAudioComponent`, `UDeathlessCameraDirector` | Layered sound; framing | M3 |

Attacks, timing windows, variants, enemy behaviour and feedback are Primary Data Assets. Code holds no tuning numbers beyond defaults.

## Choosing a variant (planned)

1. **Remove what is physically wrong.** Check pose, planted foot, blade position, facing, movement direction, distance, enemy position and combat state against the entry conditions stored with each variant.
2. **Weight what remains** by context, timing quality and how recently it was used, looking back four actions.
3. **Bridge the join** with a blend or an authored transition clip. Motion warping and IK close small gaps, within a limit set per clip.

If only one variant is valid, it repeats. A believable repeat beats a novel snap. Each forced repeat is logged, and that log is the shopping list for new animation.

## Pacing a fight (planned)

The director plans an *exchange*, not single attacks. It moves between **pressure**, **anticipation** and **recovery**, and gives each exchange an attack family, tempo, distance and defensive demand that differ from recent ones. Exchanges can skip or reorder parts, so none becomes a template.

- **May read, between attacks only:** recent player actions, posture, distance, and its own history.
- **May change:** which pattern comes next, its spacing, and the length of the opening after it.
- **May not change:** damage, timing windows, or anything about an attack after wind-up begins.
- **Both styles must pay.** Aggression earns interrupts and posture pressure. Patience earns counters and longer openings. The director may challenge a habit but never shuts it down.

## Decisions

| ID | Decision | Why |
|---|---|---|
| A-1 | Intents carry two times, onset and recognised | A swipe takes time to become a swipe. Judging it on recognition would punish the player for our detection delay |
| A-2 | Swipes fire on crossing a distance, not on release | Waiting for release adds delay to every deflection |
| A-3 | Dedicated attack and guard buttons exist beside tap and hold | On one shared button a tap is only known on release and a hold only after 180 ms |
| A-4 | Combat time is a real-time clock, separate from world time | Hit-stop slows the world. It must not stretch a timing window |
| A-5 | Every variant of an action reaches its contact pose at the same moment | Otherwise a random choice of animation would change the timing the player learned |
| A-6 | The director commits to an attack at wind-up and never revises it | It may learn habits between attacks. It may not react to an input it has already seen |
| A-7 | The combat clock decides whether a blade connects; weapon collision only places the contact effects | A physics sweep can miss at low frame rates. Tests check that the blades visibly meet at the decided moment |

## Open questions for M1

- **Late deflections.** The brief's ±160 ms cannot be symmetric, because a late input arrives after the blade lands. Now built as 160 ms early and 75 ms late, with perfect at 75 ms early and 50 ms late. Contact hit-stop has to cover the gap; `IsHitPending` reports it. Only playing can confirm this.
- **Flicking out of a guard.** If the blade lands between the start of a flick and its recognition (usually tens of milliseconds), a player who was guarding gets a guard, not a deflect. The alternative delays every guard impact by 75 ms.
