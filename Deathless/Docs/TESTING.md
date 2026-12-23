# Testing plan

## Four layers

| Layer | Answers | Runs on | Status |
|---|---|---|---|
| Logic tests (`Tests/`) | Are the rules right at every frame rate? | Any machine | 174 tests in 14 suites passing with GCC 13 and Clang 18 on Linux; memory checks clean with GCC |
| Unreal automation (`Private/Tests`) | Does it compile, load and connect? | UE 5.9 | 2 written, **never run** |
| Simulated fights | Does variation repeat or break? | Any machine | From M2 |
| People playing | Is it fun, fair and readable? | Windows PC and Pixel 8 | From M1 |

## Standing rules

- Time-based rules are tested at 30, 60, 120 and 240 FPS, and random crowded fights must replay identically down to 1 FPS.
- A new test must be seen failing before it is trusted.
- "Works" means someone ran it. Untested behaviour is reported as untested.

## M0 check by hand

1. Run `Scripts\verify.ps1`. Expect two passing tests.
2. Open the project and press Play. The screen shows black or empty space; that is expected.
3. Press every control in the [controls table](ARCHITECTURE.md#default-controls). Each should print one matching line.
4. Hold left mouse and flick four ways. Expect one line per flick, no extra attack. If flicks trigger too easily or rarely, change `PointerScale`; its default is a guess.
5. Hold a direction key. It should print once, not repeat.
6. Hold left mouse still, then flick without letting go. Expect guard, direction, then guard end on release.
7. On the Pixel 8, try every row of the [touch layout](ARCHITECTURE.md#touch-layout). Then guard with one thumb and flick with the other. Expect one line per action, and no extra mouse-style events.
8. While guarding on the phone, press Home and come back. Guard must have ended.

## Playtest questions, from M1

Watch first and ask afterwards. Record the build, device, FPS and number of fights.

| Question | Evidence |
|---|---|
| Is the first minute engaging? | Did they start a second fight without being asked? |
| Do they know why they were hit? | Ask straight after a hit; compare with the log |
| Does a perfect deflection feel special? | Can they tell perfect from good with the overlay hidden? With sound off? |
| Do guard, evade and deflect matter? | Share of each used by winners. Any one above 80% is a balance problem |
| Does the same input feel varied? | Ask them to describe the moves they did |
| Does it become repetitive? | Interest at 2, 10 and 20 minutes |
| Is the enemy readable? | Are repeat deaths to one attack falling? |
| Do animation and sound land together? | Slow-motion capture of the contact frame |
| Do they want a rematch? | Do they take it? |

## Combat analytics, from M1

Developer builds only. Every fight writes one file on the local machine; nothing is sent anywhere.

| Measure | Look closer when |
|---|---|
| Same animation twice in a row | Another variant was valid |
| Forced repeats | The same gap keeps appearing: commission that clip |
| Repeated player sequences | One three-move sequence passes 15% of all sequences |
| Repeated enemy patterns | The same pattern comes twice running, or one passes 25% |
| Action distribution | Any one defence passes 80% among winners |
| Combo diversity | It falls as players improve, which means a dominant combo |
| Deflection success, by attack, device and direction | One attack or device sits far from the rest |
| Input to first visible response | Over 50 ms at 60 FPS |
| Time in each combat state | Players spend long stretches waiting or locked in recovery |

These limits are starting guesses, to be corrected against what players say. **A good score never overrules a bored player.**

## Variation, from M2

Simulate 10,000 exchanges for each player style (aggressive, defensive, random, one-button). Fail on an illegal transition, a contact time that moved, an avoidable immediate repeat, an attack altered after wind-up, or a style that cannot win. Report the measures above.

## Performance, from M3

Kept separate from gameplay quality: passing one says nothing about the other. Always measured in a packaged build, in the same scripted worst case of a posture break into a deathblow with all effects on.

| Test | Target |
|---|---|
| Minimum PC | 60 FPS, slowest 1% of frames within 20 ms |
| Target PC | 120 FPS, slowest 1% of frames within 10 ms |
| Pixel 8 | 60 FPS proposed, to be confirmed on the device; also measured after 30 minutes of heat |
| Input to screen | Measured with high-speed video at both frame rates |
| Impact sync | Blade contact, spark and sound within one frame at 60 FPS |
| Blade contact | Blades visibly meet for every variant at 30, 60 and 120 FPS |
| CPU, GPU and memory | Recorded per build. Memory stays flat over 20 rematches |
| Shaders and loading | No visible hitch in the first fight after a clean install |
| Graphics presets | All four keep the outlines, tones and telegraphs readable |

Both PCs still have to be chosen, while the phone is fixed as a Pixel 8; see R-11 in [Risks](RISKS.md).

## Final quality gate

DEATHLESS is not called complete until every line is signed off with evidence. Playtests use people who did not work on the game. **Passed so far: 0 of 10.**

| # | Requirement | Evidence | Passed |
|---|---|---|---|
| 1 | Combat stays enjoyable over repeated encounters | Playtests at 2, 10 and 20 minutes, and a return session | no |
| 2 | The same input gives variations that make sense | Players describe different moves; analytics agrees | no |
| 3 | Combos are fluid and not fixed scripts | Combo diversity; review of recorded fights | no |
| 4 | The enemy is varied but fair | Director log; players explain their own deaths | no |
| 5 | Animation transitions look physically credible | Animator reviews slow-motion footage | no |
| 6 | Every important impact has picture and sound | Checklist against the impact hierarchy | no |
| 7 | The style is consistent and recognisable | Review against the art direction guide | no |
| 8 | Performance is stable on documented hardware | Performance report from both PCs | no |
| 9 | No critical system hides a placeholder | Asset register shows none | no |
| 10 | Players have a real reason to replay | They start a rematch without being asked | no |
