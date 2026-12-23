#pragma once

// Engine-free. The player's strikes: how long they take and what they do.

namespace Deathless
{
	enum class EStrikeKind { Attack, Counter, Punish, Deathblow };
	enum class EEnemyStance { Guarding, WindingUp, Striking, Recovering, Broken };

	// Seconds from the start of the move. Every animation variant of a move shares these.
	struct FStrikeTiming
	{
		double Contact = 0.0;
		double CancelUntil = 0.0; // before this it can still turn into a defence
		double FreeFrom = 0.0;    // after this the sword can defend or strike again
	};

	struct FStrikeEffect
	{
		double Damage = 0.0;
		double EnemyPosture = 0.0;
		bool bInterrupts = false;
		bool bDeathblow = false;
	};

	inline constexpr FStrikeTiming StrikeTiming(EStrikeKind Kind)
	{
		switch (Kind)
		{
		case EStrikeKind::Counter:   return {0.12, 0.00, 0.30};
		case EStrikeKind::Punish:    return {0.16, 0.05, 0.36};
		case EStrikeKind::Deathblow: return {0.35, 0.00, 1.20};
		case EStrikeKind::Attack:    break;
		}
		return {0.20, 0.08, 0.38};
	}

	// Counters win the posture fight and can interrupt. Punishes win the health fight.
	// That is the choice between deflecting and evading.
	inline constexpr FStrikeEffect ComputeStrikeEffect(EStrikeKind Kind, EEnemyStance Stance)
	{
		const bool bGuarding = Stance == EEnemyStance::Guarding;
		switch (Kind)
		{
		case EStrikeKind::Counter:
			return {bGuarding ? 4.0 : 8.0, 25.0, Stance == EEnemyStance::WindingUp, false};
		case EStrikeKind::Punish:
			return {bGuarding ? 0.0 : 22.0, 8.0, false, false};
		case EStrikeKind::Deathblow:
			if (Stance == EEnemyStance::Broken)
			{
				return {0.0, 0.0, true, true};
			}
			break;
		case EStrikeKind::Attack:
			break;
		}
		return {bGuarding ? 0.0 : 10.0, bGuarding ? 5.0 : 10.0, false, false};
	}
}
