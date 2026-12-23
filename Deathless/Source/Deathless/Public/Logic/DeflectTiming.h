#pragma once

// Engine-free. Times are seconds on the combat clock, which hit-stop does not slow.

namespace Deathless
{
	// The late side is shorter because a late input arrives after the blade has landed.
	struct FTimingWindows
	{
		double PerfectEarly = 0.075;
		double PerfectLate = 0.050;
		double GoodEarly = 0.160;
		double GoodLate = 0.075;

		// For difficulty and accessibility settings.
		FTimingWindows Scaled(double Scale) const
		{
			return {PerfectEarly * Scale, PerfectLate * Scale, GoodEarly * Scale, GoodLate * Scale};
		}
	};

	enum class ETimingGrade { TooEarly, Good, Perfect, TooLate };

	struct FTimingJudgement
	{
		ETimingGrade Grade = ETimingGrade::TooEarly;
		double Error = 0.0; // seconds from contact; negative is early
	};

	// Absorbs floating-point noise at window edges.
	inline constexpr double TimeTolerance = 1e-9;

	inline FTimingJudgement JudgeTiming(double ContactTime, double InputTime, const FTimingWindows& Windows)
	{
		const double Error = InputTime - ContactTime;
		if (Error < -Windows.GoodEarly - TimeTolerance)
		{
			return {ETimingGrade::TooEarly, Error};
		}
		if (Error > Windows.GoodLate + TimeTolerance)
		{
			return {ETimingGrade::TooLate, Error};
		}
		const bool bPerfect = Error >= -Windows.PerfectEarly - TimeTolerance && Error <= Windows.PerfectLate + TimeTolerance;
		return {bPerfect ? ETimingGrade::Perfect : ETimingGrade::Good, Error};
	}
}
