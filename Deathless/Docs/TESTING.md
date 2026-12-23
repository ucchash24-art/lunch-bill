# Testing plan

## Four layers

| Layer | Answers | Runs on | Status |
|---|---|---|---|
| Logic tests (`Tests/`) | Are the rules right at every frame rate? | Any machine | 9 gesture tests passing with GCC 13 and Clang 18 on Linux |
| Unreal automation (`Private/Tests`) | Does it compile, load and connect? | UE 5.9 | 2 written, **never run** |
| Simulated fights | Does variation repeat or break? | Any machine | From M2 |
| People playing | Is it fun, fair and readable? | Windows PC | From M1 |

## Standing rules

- Time-based rules are tested at 30, 60, 120 and 240 FPS.
- A new test must be seen failing before it is trusted.
- "Works" means someone ran it. Untested behaviour is reported as untested.

## M0 check by hand

1. Run `Scripts\verify.ps1`. Expect two passing tests.
2. Open the project and press Play. The screen shows black or empty space; that is expected.
3. Press every control in the [controls table](ARCHITECTURE.md#default-controls). Each should print one matching line.
4. Hold left mouse and flick four ways. Expect one line per flick, no extra attack. If flicks trigger too easily or rarely, change `PointerScale`; its default is a guess.
5. Hold a direction key. It should print once, not repeat.
6. Hold left mouse still, then flick without letting go. Expect guard, direction, then guard end on release.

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

## Variation, from M2

Simulate 10,000 exchanges for each player style (aggressive, defensive, random, one-button). Fail on an illegal transition, a contact time that moved, or an avoidable immediate repeat. Report the most common three-move sequences, because even legal variety can feel monotonous.
