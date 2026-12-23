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

	// Timing grows with the drawing: every part of it lands, and power is paid for in commitment.
	// A deathblow is one blow however it was drawn; a grander drawing only makes it grander.
	inline FStrikeTiming StrikeTiming(EStrikeKind Kind, const FDrawing& Drawing = {})
	{
		const double Extra = Drawing.Tier - 1;
		if (Kind == EStrikeKind::Deathblow)
		{
			return {0.35 + 0.12 * Extra, 0.0, 1.20 + 0.12 * Extra};
		}
		const bool bCounter = Kind == EStrikeKind::Counter, bPunish = Kind == EStrikeKind::Punish;
		FStrikeTiming T;
		if (Drawing.Link > 0)
		{
			// A flick lands almost at once. Only the finisher takes a breath.
			T.Contact = (bCounter ? 0.09 : 0.11) + 0.03 * Extra;
			T.CancelUntil = bCounter ? 0.0 : 0.08;
			T.FreeFrom = T.Contact + (bCounter || bPunish ? 0.13 : 0.17) + 0.05 * Extra;
			return T;
		}
		T.Contact = (bCounter ? 0.12 : bPunish ? 0.16 : 0.20) + 0.03 * Extra;
		T.CancelUntil = bCounter ? 0.0 : bPunish ? 0.05 : 0.08;
		T.Hits = Drawing.Count;
		T.HitGap = bCounter || bPunish ? 0.11 : 0.13;
		T.FreeFrom = T.Contact + T.HitGap * (T.Hits - 1) + (bPunish ? 0.20 : 0.18) + 0.06 * Extra;
		return T;
	}

	// The effect of each hit. Counters win the posture fight and can interrupt. Punishes win the
	// health fight. That is the choice between deflecting and evading. Power raises both.
	inline FStrikeEffect ComputeStrikeEffect(EStrikeKind Kind, EEnemyStance Stance, const FDrawing& Drawing = {}, bool bFlank = false)
	{
		if (bFlank && Kind != EStrikeKind::Deathblow)
		{
			// From the side his guard is no use. An ordinary cut gains most: the angle is its opening.
			FStrikeEffect E = ComputeStrikeEffect(Kind, Stance == EEnemyStance::Guarding ? EEnemyStance::Recovering : Stance, Drawing, false);
			E.Damage *= Kind == EStrikeKind::Attack ? 2.0 : 1.35;
			E.EnemyPosture *= 1.25;
			return E;
		}
		if (Kind == EStrikeKind::Deathblow && Stance == EEnemyStance::Broken)
		{
			return {0.0, 0.0, true, true};
		}
		const bool bGuarding = Stance == EEnemyStance::Guarding;
		const double P = Drawing.Power;
		const double Heavy = Drawing.Count <= 2 ? 1.0 + 0.3 * P : 1.0; // few big cuts lean on his stance
		FStrikeEffect E;
		if (Drawing.Link > 1)
		{
			// The first cut of a flurry carries the opening; the rest build towards the finisher.
			switch (Kind)
			{
			case EStrikeKind::Counter: return {(bGuarding ? 1.5 : 3.0) * (1.0 + 3.0 * P), 6.0 * (1.0 + 1.2 * P), Stance == EEnemyStance::WindingUp, false};
			case EStrikeKind::Punish:  return {bGuarding ? 0.0 : 5.0 * (1.0 + 1.2 * P), 3.0 * (1.0 + P), false, false};
			default:                   return {bGuarding ? 0.0 : 2.0 * (1.0 + 2.2 * P), (bGuarding ? 0.5 : 1.5) * (1.0 + 1.5 * P), false, false};
			}
		}
		if (Drawing.Link == 1 && Kind == EStrikeKind::Attack)
		{
			// Quick and unearned, so it is worth little. Openings are where he is beaten.
			return {bGuarding ? 0.0 : 4.0 * (1.0 + 2.2 * P), (bGuarding ? 2.0 : 4.0) * (1.0 + 1.5 * P), false, false};
		}
		switch (Kind)
		{
		case EStrikeKind::Counter:
			E = {(bGuarding ? 4.0 : 8.0) * (1.0 + 3.0 * P), 25.0 * (1.0 + 1.2 * P) * Heavy, Stance == EEnemyStance::WindingUp, false};
			break;
		case EStrikeKind::Punish:
			E = {bGuarding ? 0.0 : 22.0 * (1.0 + 1.2 * P), 8.0 * (1.0 + P) * Heavy, false, false};
			break;
		default:
			E = {bGuarding ? 0.0 : 10.0 * (1.0 + 2.2 * P), (bGuarding ? 5.0 : 10.0) * (1.0 + 1.5 * P) * Heavy, false, false};
			break;
		}
		E.Damage /= Drawing.Count;
		E.EnemyPosture /= Drawing.Count;
		return E;
	}
}
