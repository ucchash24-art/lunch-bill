#pragma once

// One list of checks with two hosts: Tests/run.sh and the Unreal automation test.

#include "Rules/DimensionShiftRules.h"

#include <initializer_list>

namespace DimensionRules
{
	template <typename CheckFn> // void(const char* What, bool bPassed)
	void RunShiftChecks(CheckFn&& Check)
	{
		const FShiftTuning T;
		const auto Run = [](FDimensionShift& S, float Seconds, float Dt, bool bInside, auto&& Until)
		{
			for (float Time = 0.f; Time < Seconds; Time += Dt) { if (Until(S.Tick(Dt, bInside))) { return Time + Dt; } }
			return -1.f;
		};
		const auto Never = [](const FShiftEvents&) { return false; };

		{
			FDimensionShift S;
			const FShiftEvents E = S.Request();
			Check("a press shifts within the same call", E.bShifted && S.GetSide() == EWorldSide::Echo && S.IsGhosted());
			Check("entering the Echo costs energy", S.GetEnergy() == T.MaxEnergy - T.EntryCost);
			Run(S, 0.3f, 1.f / 60.f, false, Never);
			const float Before = S.GetEnergy();
			Check("coming home is free", S.Request().bShifted && S.GetSide() == EWorldSide::Present && S.GetEnergy() == Before);
		}
		{
			FDimensionShift S; S.Request();
			S.Tick(0.05f, false); S.Request();
			Check("a press too early in the cooldown is dropped", Run(S, 0.4f, 1.f / 60.f, false, [](const FShiftEvents& E) { return E.bShifted; }) < 0.f);
		}
		for (const float Fps : { 5.f, 20.f, 30.f, 60.f, 120.f })
		{
			FDimensionShift S; S.Request();
			S.Tick(0.15f, false);
			const bool bNotYet = !S.Request().bShifted;
			Check("a press late in the cooldown is honoured at any frame rate", bNotYet && Run(S, 0.2f, 1.f / Fps, false, [](const FShiftEvents& E) { return E.bShifted; }) > 0.f && S.GetSide() == EWorldSide::Present);
		}
		for (const float Fps : { 30.f, 60.f, 120.f })
		{
			FDimensionShift S; S.Request();
			const float Out = Run(S, 20.f, 1.f / Fps, false, [](const FShiftEvents& E) { return E.bForced; });
			const float Expected = (T.MaxEnergy - T.EntryCost) / T.EchoDrain;
			Check("energy lasts the same time at any frame rate", Out > Expected - 0.05f && Out < Expected + 0.05f);
			Check("running out sends the car home, ghosted", S.GetSide() == EWorldSide::Present && S.IsGhosted());
			Run(S, T.Cooldown + 0.05f, 1.f / Fps, false, Never);
			Check("an empty core refuses to shift", S.Request().bDenied && S.GetSide() == EWorldSide::Present);
			Run(S, 20.f, 1.f / Fps, false, Never);
			Check("energy refills and stops at the maximum", S.GetEnergy() == T.MaxEnergy);
		}
		{
			FDimensionShift S; S.Request();
			const float Out = Run(S, 2.f, 1.f / 120.f, false, [](const FShiftEvents& E) { return E.bSolid; });
			Check("the car turns solid when the grace ends", Out > T.Grace - 0.01f && Out < T.Grace + 0.02f && !S.IsGhosted());
		}
		{
			FDimensionShift S; S.Request();
			Run(S, T.Grace + 0.2f, 1.f / 60.f, true, Never);
			const bool bHeld = S.IsGhosted();
			const FShiftEvents E = S.Tick(1.f / 60.f, false);
			Check("arriving inside an obstacle stays safe until clear of it", bHeld && E.bSolid && !E.bEmbedded);
		}
		{
			FDimensionShift S; S.Request();
			bool bEmbedded = false;
			const float Out = Run(S, 5.f, 1.f / 60.f, true, [&](const FShiftEvents& E) { bEmbedded = E.bEmbedded; return E.bSolid; });
			Check("nobody can drive inside a wall for ever", bEmbedded && Out < T.Grace + T.MaxEmbedded + 0.05f);
		}
		{
			FDimensionShift S; S.Request();
			const float Before = S.GetEnergy();
			S.Tick(0.f, true);
			Check("a paused frame changes nothing", S.GetEnergy() == Before && S.IsGhosted());
		}
	}
}
