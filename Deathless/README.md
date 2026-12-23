# DEATHLESS

*The art of the perfect deflection.* A precision sword-combat game for Windows PC and Android in Unreal Engine 5.9, C++ gameplay with Blueprint presentation.

**Status: M0 is not finished; M1's rules have started early.** The player's combat rules (deflect, evade, guard, attack, counter, posture) and touch gestures are written and tested without the engine. **The Unreal code has never been compiled**, because no machine with the engine has been available yet, and nothing is playable in Unreal. A browser duel running the same rules is playable in `Prototypes/WebDuel`.

| Check | Needs | Command, from this folder |
|---|---|---|
| Engine-free rules | CMake and a C++20 compiler | `cmake -S Tests -B Saved/LogicTests && cmake --build Saved/LogicTests && ctest --test-dir Saved/LogicTests -C Debug` |
| Unreal build and automation tests | Windows, UE 5.9, Visual Studio | `.\Scripts\verify.ps1 -EngineRoot "C:\Program Files\Epic Games\UE_5.9"` |

Docs: [Architecture](Docs/ARCHITECTURE.md) · [Roadmap](Docs/ROADMAP.md) · [Assets](Docs/ASSET_REGISTER.md) · [Risks](Docs/RISKS.md) · [Testing](Docs/TESTING.md)
