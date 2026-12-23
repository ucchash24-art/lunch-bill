#pragma once

// Engine-free. Times are seconds on the combat clock and must not go backwards.

#include <algorithm>

namespace Deathless
{
	struct FPostureConfig
	{
		double Max = 100.0;
		double RecoveryDelay = 1.0;
		double RecoveryPerSecond = 12.0;
		double BreakSeconds = 2.0;
		double NonBreakingLimit = 0.95; // fraction of Max that safe pressure can reach
	};

	// A wounded fighter recovers slowly, so health damage matters to the posture fight.
	inline double PostureRecoveryScale(double HealthFraction, bool bGuarding)
	{
		const double Health = std::clamp(HealthFraction, 0.0, 1.0);
		return (0.25 + 0.75 * Health) * (bGuarding ? 1.5 : 1.0);
	}

	class FPosture
	{
	public:
		explicit FPosture(const FPostureConfig& InConfig = {}) : Config(InConfig) {}

		// Returns true if this pressure caused a break.
		bool Add(double Time, double Amount, bool bCanBreak = true)
		{
			Advance(Time);
			if (bBroken || Amount <= 0.0)
			{
				return false;
			}
			const double Limit = bCanBreak ? Config.Max : std::max(Value, Config.Max * Config.NonBreakingLimit);
			Value = std::min(Value + Amount, Limit);
			RecoveryStart = Time + Config.RecoveryDelay;
			if (bCanBreak && Value >= Config.Max)
			{
				bBroken = true;
				BreakEnd = Time + Config.BreakSeconds;
				return true;
			}
			return false;
		}

		void Advance(double Time)
		{
			if (bBroken && Time >= BreakEnd)
			{
				bBroken = false;
				Value = 0.0;
			}
			const double RecoveringFor = Time - std::max(LastTime, RecoveryStart);
			if (!bBroken && RecoveringFor > 0.0)
			{
				Value = std::max(0.0, Value - RecoveringFor * Config.RecoveryPerSecond * RecoveryScale);
			}
			LastTime = std::max(LastTime, Time);
		}

		void SetRecoveryScale(double Time, double Scale)
		{
			Advance(Time);
			RecoveryScale = Scale;
		}

		double GetValue() const { return Value; }
		bool IsBroken() const { return bBroken; }
		double GetBreakEnd() const { return BreakEnd; }

	private:
		FPostureConfig Config;
		double Value = 0.0;
		double LastTime = 0.0;
		double RecoveryStart = 0.0;
		double RecoveryScale = 1.0;
		double BreakEnd = 0.0;
		bool bBroken = false;
	};
}
