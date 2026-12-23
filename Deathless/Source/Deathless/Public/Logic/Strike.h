#pragma once

// Engine-free. The player's strikes: how long they take and what they do.

#include "Logic/StrokeInput.h"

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
		int Hits = 1;
		double HitGap = 0.0;      // between the hits of a flurry
	};

	struct FStrikeEffect
	{
		double Damage = 0.0;
		double EnemyPosture = 0.0;
		bool bInterrupts = false;
		bool bDeathblow = false;
	};

	// What was drawn picks the technique:
	//   Line    a fast cut
	//   Vee     Split: slow and heavy, cracks a guard
	//   Caret   Leap: passes over low attacks
	//   Zigzag  Flurry: three quick cuts, poor against a guard
	//   Circle  Whirl: turns aside whatever lands during the spin (see FPlayerCombat)
	inline constexpr FStrikeTiming StrikeTiming(EStrikeKind Kind, EStrokeShape Shape = EStrokeShape::Line)
	{
		if (Kind != EStrikeKind::Deathblow)
		{
			const bool bPlain = Kind == EStrikeKind::Attack;
			switch (Shape)
			{
			case EStrokeShape::Vee:    return bPlain ? FStrikeTiming{0.42, 0.14, 0.66} : FStrikeTiming{0.24, 0.0, 0.48};
			case EStrokeShape::Caret:  return bPlain ? FStrikeTiming{0.34, 0.08, 0.58} : FStrikeTiming{0.22, 0.0, 0.44};
			case EStrokeShape::Zigzag: return bPlain ? FStrikeTiming{0.16, 0.06, 0.72, 3, 0.14} : FStrikeTiming{0.12, 0.0, 0.56, 3, 0.11};
			case EStrokeShape::Circle: return bPlain ? FStrikeTiming{0.26, 0.08, 0.52} : FStrikeTiming{0.18, 0.0, 0.42};
			case EStrokeShape::Line:
			case EStrokeShape::None:   break;
			}
		}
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
	// For a flurry this is the effect of each hit.
	inline constexpr FStrikeEffect ComputeStrikeEffect(EStrikeKind Kind, EEnemyStance Stance, EStrokeShape Shape = EStrokeShape::Line)
	{
		const bool bGuarding = Stance == EEnemyStance::Guarding;
		if (Kind != EStrikeKind::Deathblow && Shape != EStrokeShape::Line && Shape != EStrokeShape::None)
		{
			const bool bCounter = Kind == EStrikeKind::Counter;
			const bool bPunish = Kind == EStrikeKind::Punish;
			FStrikeEffect E;
			switch (Shape)
			{
			case EStrokeShape::Vee:    E = bCounter ? FStrikeEffect{10.0, 38.0} : bPunish ? FStrikeEffect{26.0, 16.0} : FStrikeEffect{16.0, 22.0}; break;
			case EStrokeShape::Caret:  E = bCounter ? FStrikeEffect{14.0, 24.0} : bPunish ? FStrikeEffect{28.0, 8.0} : FStrikeEffect{14.0, 12.0}; break;
			case EStrokeShape::Zigzag: E = bCounter ? FStrikeEffect{7.0, 9.0} : bPunish ? FStrikeEffect{11.0, 3.0} : FStrikeEffect{7.0, 4.0}; break;
			default:                   E = bCounter ? FStrikeEffect{9.0, 28.0} : bPunish ? FStrikeEffect{20.0, 14.0} : FStrikeEffect{9.0, 12.0}; break;
			}
			E.bInterrupts = bCounter && Stance == EEnemyStance::WindingUp;
			if (bGuarding)
			{
				E.Damage = bCounter ? E.Damage * 0.5 : Shape == EStrokeShape::Vee ? 4.0 : 0.0;
				E.EnemyPosture = bCounter ? E.EnemyPosture : E.EnemyPosture * (Shape == EStrokeShape::Vee ? 0.75 : 0.5);
			}
			return E;
		}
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
