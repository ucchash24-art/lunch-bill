#pragma once

// Engine-free. The Ronin's attacks and how he chooses between them. A pattern is fixed the
// moment it is chosen, at wind-up; nothing here ever looks at the player's current input.

#include "Logic/DefenseResolver.h"

#include <algorithm>
#include <vector>

namespace Deathless
{
	// Left and right are the player's. The new families use the same four directions, so
	// nothing extra has to be learned to survive them; a seal asks for a shape instead.
	enum class EAttackFamily { Overhead, SlashRight, SlashLeft, Sweep, Thrust, FallingRight, FallingLeft, RisingRight, LeapSmash, DrawCut, Seal };

	inline FIncomingAttack MakeAttack(EAttackFamily Family, int Id, double ContactTime, double WindowScale = 1.0, EStrokeShape Sigil = EStrokeShape::Vee)
	{
		using EDir = ESwipeDirection;
		const unsigned Sides = DirectionBit(EDir::Left) | DirectionBit(EDir::Right);
		FIncomingAttack A;
		A.Id = Id;
		A.ContactTime = ContactTime;
		A.Windows = A.Windows.Scaled(WindowScale);
		A.EvadeEarly *= WindowScale;
		A.PerfectEvadeEarly *= WindowScale;
		switch (Family)
		{
		case EAttackFamily::Overhead:
			A.Answer = EDir::Up;
			A.EvadeDirections = Sides;
			A.Damage = 22.0;
			A.PostureDamage = 24.0;
			break;
		case EAttackFamily::SlashRight:
			A.StepDirections = DirectionBit(EDir::Left); // away from the side it comes from
			A.Answer = EDir::Right;
			A.EvadeDirections = DirectionBit(EDir::Down);
			A.Damage = 16.0;
			break;
		case EAttackFamily::SlashLeft:
			A.StepDirections = DirectionBit(EDir::Right); // away from the side it comes from
			A.Answer = EDir::Left;
			A.EvadeDirections = DirectionBit(EDir::Down);
			A.Damage = 16.0;
			break;
		case EAttackFamily::Sweep:
			A.Answer = EDir::Down;
			A.EvadeDirections = DirectionBit(EDir::Up);
			A.Damage = 18.0;
			break;
		case EAttackFamily::Thrust:
			A.Answer = EDir::Up;
			A.EvadeDirections = Sides;
			A.bGuardable = false;
			A.Damage = 28.0;
			A.PostureDamage = 28.0;
			break;
		case EAttackFamily::FallingRight: // diagonal, from high on the right
			A.Answer = EDir::Right;
			A.AlsoDeflects = DirectionBit(EDir::Up);
			A.EvadeDirections = DirectionBit(EDir::Left);
			A.Damage = 18.0;
			break;
		case EAttackFamily::FallingLeft:
			A.Answer = EDir::Left;
			A.AlsoDeflects = DirectionBit(EDir::Up);
			A.EvadeDirections = DirectionBit(EDir::Right);
			A.Damage = 18.0;
			break;
		case EAttackFamily::RisingRight: // diagonal, from low on the right
			A.Answer = EDir::Right;
			A.AlsoDeflects = DirectionBit(EDir::Down);
			A.EvadeDirections = DirectionBit(EDir::Left);
			A.Damage = 18.0;
			break;
		case EAttackFamily::LeapSmash:
			A.Answer = EDir::Up;
			A.EvadeDirections = Sides;
			A.bGuardable = false;
			A.Damage = 30.0;
			A.PostureDamage = 34.0;
			break;
		case EAttackFamily::DrawCut: // sheathed, still, then one very fast cut
			A.Answer = EDir::Right;
			A.EvadeDirections = DirectionBit(EDir::Down);
			A.Damage = 24.0;
			A.PostureDamage = 26.0;
			break;
		case EAttackFamily::Seal:
			A.Answer = EDir::None;
			A.Sigil = Sigil;
			A.bGuardable = false;
			A.Damage = 26.0;
			A.PostureDamage = 30.0;
			break;
		}
		return A;
	}

	struct FPatternHit
	{
		EAttackFamily Family;
		double Lead; // first hit: wind-up. Later hits: time since the previous contact
		bool bFeint = false;
		EAttackFamily FeintAs = EAttackFamily::Overhead; // what the wind-up pretends to be
		EStrokeShape Sigil = EStrokeShape::None;
	};

	struct FPattern
	{
		int Id;
		int FromPhase;
		std::vector<FPatternHit> Hits;
	};

	// A feint shows its true direction for at least this long before contact.
	inline constexpr double FeintReveal = 0.50;

	inline const std::vector<FPattern>& RoninPatterns()
	{
		using F = EAttackFamily;
		static const std::vector<FPattern> Patterns = {
			// Phase 1: one question at a time.
			{1, 1, {{F::Overhead, 0.90}}},
			{2, 1, {{F::SlashRight, 0.85}}},
			{3, 1, {{F::SlashLeft, 0.85}}},
			{4, 1, {{F::Sweep, 0.90}}},
			{5, 1, {{F::SlashRight, 0.85}, {F::SlashLeft, 0.62}}},
			{16, 1, {{F::FallingRight, 0.85}}},
			{17, 1, {{F::FallingLeft, 0.85}}},
			{18, 1, {{F::Seal, 2.60, false, F::Seal, EStrokeShape::Vee}}},
			// Phase 2: combinations, a delay, and an attack guard cannot stop.
			{6, 2, {{F::Overhead, 1.30}}},
			{7, 2, {{F::Thrust, 0.85}}},
			{8, 2, {{F::SlashLeft, 0.80}, {F::SlashRight, 0.50}}},
			{9, 2, {{F::Overhead, 0.80}, {F::Sweep, 0.60}}},
			{10, 2, {{F::SlashLeft, 0.80}, {F::SlashRight, 0.50}, {F::Overhead, 0.62}}},
			{19, 2, {{F::RisingRight, 0.80}, {F::FallingLeft, 0.60}}},
			{20, 2, {{F::LeapSmash, 1.15}}},
			{21, 2, {{F::DrawCut, 1.45}}},
			{22, 2, {{F::Seal, 2.40, false, F::Seal, EStrokeShape::Circle}}},
			{23, 2, {{F::Seal, 2.40, false, F::Seal, EStrokeShape::Caret}}},
			// Phase 3: feints and longer strings.
			{11, 3, {{F::Sweep, 1.05, true, F::Overhead}}},
			{12, 3, {{F::SlashLeft, 1.00, true, F::SlashRight}}},
			{13, 3, {{F::SlashRight, 0.70}, {F::SlashLeft, 0.42}, {F::SlashRight, 0.42}, {F::Thrust, 0.70}}},
			{14, 3, {{F::Overhead, 0.65}}},
			{15, 3, {{F::Sweep, 0.75}, {F::Overhead, 0.48}}},
			{24, 3, {{F::FallingRight, 0.70}, {F::FallingLeft, 0.46}, {F::RisingRight, 0.46}, {F::LeapSmash, 1.00}}},
			{25, 3, {{F::DrawCut, 1.10}, {F::SlashLeft, 0.55}}},
			{26, 3, {{F::Seal, 2.20, false, F::Seal, EStrokeShape::Zigzag}}},
			{27, 3, {{F::SlashRight, 0.75}, {F::Seal, 1.90, false, F::Seal, EStrokeShape::Vee}}},
		};
		return Patterns;
	}

	class FEnemyDirector
	{
	public:
		explicit FEnemyDirector(unsigned Seed) : State(Seed * 2654435761u + 1u) {}

		// Favours the current phase's patterns and avoids the last three used.
		const FPattern& Choose(int Phase)
		{
			const auto& All = RoninPatterns();
			double Total = 0.0;
			for (const FPattern& P : All) { Total += Weight(P, Phase); }
			double Roll = Random() * Total;
			const FPattern* Chosen = nullptr;
			for (const FPattern& P : All)
			{
				const double W = Weight(P, Phase);
				if (W <= 0.0) { continue; }
				Chosen = &P;
				Roll -= W;
				if (Roll < 0.0) { break; }
			}
			Recent.insert(Recent.begin(), Chosen);
			if (Recent.size() > 3) { Recent.pop_back(); }
			return *Chosen;
		}

		// 0 up to 1.
		double Random()
		{
			State = State * 1664525u + 1013904223u;
			return double(State >> 8) / 16777216.0;
		}

	private:
		double Weight(const FPattern& P, int Phase) const
		{
			if (P.FromPhase > Phase || std::find(Recent.begin(), Recent.end(), &P) != Recent.end())
			{
				return 0.0;
			}
			double W = P.FromPhase == Phase ? 3.0 : 1.0;
			if (!Recent.empty() && Recent[0]->Hits.back().Family == P.Hits[0].Family) { W *= 0.35; }
			if (!Recent.empty() && Recent[0]->Hits.size() > 1 && P.Hits.size() > 1) { W *= 0.5; } // breathe after a string
			return W;
		}

		unsigned State;
		std::vector<const FPattern*> Recent;
	};
}
