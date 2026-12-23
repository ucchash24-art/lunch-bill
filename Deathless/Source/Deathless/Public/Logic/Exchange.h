#pragma once

// Engine-free. What each defensive result costs both fighters.

#include "Logic/DefenseResolver.h"

namespace Deathless
{
	// Multiples of the attack's own posture damage.
	struct FExchangeRules
	{
		double PerfectToAttacker = 1.5;
		double GoodToAttacker = 0.5;
		double GoodToDefender = 0.3;
		double GuardToDefender = 1.0;
		double HitToDefender = 0.5;
	};

	struct FExchangeEffect
	{
		double Damage = 0.0;
		double DefenderPosture = 0.0;
		double AttackerPosture = 0.0;
		bool bCanBreakDefender = true;
		bool bOpensCounter = false;
		bool bOpensPunish = false;
	};

	inline FExchangeEffect ComputeEffect(const FDefenseOutcome& Outcome, const FExchangeRules& Rules = {})
	{
		const double Posture = Outcome.Attack.PostureDamage;
		FExchangeEffect Effect;
		switch (Outcome.Result)
		{
		case EDefenseResult::PerfectDeflect:
			Effect.AttackerPosture = Posture * Rules.PerfectToAttacker;
			Effect.bCanBreakDefender = false;
			Effect.bOpensCounter = true;
			break;
		case EDefenseResult::GoodDeflect:
			Effect.AttackerPosture = Posture * Rules.GoodToAttacker;
			Effect.DefenderPosture = Posture * Rules.GoodToDefender;
			Effect.bCanBreakDefender = false;
			break;
		case EDefenseResult::PerfectEvade:
			Effect.bOpensPunish = true;
			break;
		case EDefenseResult::Evaded:
			break;
		case EDefenseResult::Guarded:
			Effect.DefenderPosture = Posture * Rules.GuardToDefender;
			break;
		case EDefenseResult::Hit:
			Effect.Damage = Outcome.Attack.Damage;
			Effect.DefenderPosture = Posture * Rules.HitToDefender;
			break;
		}
		return Effect;
	}
}
