# Dimension Racer

Unreal Engine 5 racing game with two dimensions on one road. Targets: Windows PC and Android.

**Status: milestone 1 of 8. There is nothing to play yet.**

| Part | State |
|---|---|
| Shift rules (`Public/Rules`) | Compiled and tested outside Unreal |
| Unreal layer (everything else in `Source`) | **Never compiled.** Written without access to an engine |
| Art, maps, vehicle, input assets | None |

## Setup

1. Install Unreal Engine 5.8 with Android support, and a Visual Studio version that release supports. For another engine version, right-click the `.uproject` and choose *Switch Unreal Engine version*.
2. Install Git LFS and run `git lfs install` before adding any `.uasset` or `.umap`.
3. With the editor closed, build (adjust both paths):

       "C:\Program Files\Epic Games\UE_5.8\Engine\Build\BatchFiles\Build.bat" DimensionRacerEditor Win64 Development -Project="C:\path\to\DimensionRacer.uproject" -WaitMutex

4. Run the tests:

       "C:\Program Files\Epic Games\UE_5.8\Engine\Binaries\Win64\UnrealEditor-Cmd.exe" "C:\path\to\DimensionRacer.uproject" -ExecCmds="Automation RunTest DimensionRacer;Quit" -unattended -nullrhi -nosplash

   Expect `DimensionRacer.Shift.Rules` to run and pass. A run that lists no tests is a failure.

The rules alone need only a C++20 compiler: `Tests/run.sh`.

## Finish milestone 1 in the editor

These need a person (or Claude connected to a running editor). All art here is a **placeholder**.

1. Add Epic's Vehicle template content (Content Drawer > Add > Add Feature or Content Pack). Duplicate its sports car Blueprint and work on the copy.
2. Add a **Dimension Shift** component. Create a digital Input Action for shift, map Space and a touch button, and call `Request Shift` on *Started*.
3. In a test map, place a wall across the road with a **Dimension Member** component set to Present / Obstacle, and another further on set to Echo / Obstacle.
4. Play. It passes when all of these hold:
   - The Present wall stops the car. After a shift it is gone and the car drives through where it stood.
   - Shifting back while inside a wall does not throw the car. Staying inside about 1.35 s fires `On Embedded`.
   - In Unreal Insights, `DimensionShow` stays under 1 ms on PC with the test map's actors.
5. Then set a member to Surface and build an Echo-only ramp. Check that **the wheels** as well as the body ignore it in the Present: see the first risk in [the plan](docs/PLAN.md).

[Plan, architecture, assets and risks](docs/PLAN.md)
