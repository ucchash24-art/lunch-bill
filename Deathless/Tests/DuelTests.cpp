#include "Logic/Duel.h"
#include "TestSupport.h"

#include <algorithm>
#include <functional>
#include <set>

using namespace Deathless;

using EDir = ESwipeDirection;

TEST(EveryAttackCanBeReadInTime)
{
	for (const FPattern& P : RoninPatterns())
	{
		EXPECT(P.Hits[0].Lead >= 0.60);
		for (size_t I = 1; I < P.Hits.size(); ++I) { EXPECT(P.Hits[I].Lead >= 0.40); }
		for (const FPatternHit& H : P.Hits)
		{
			if (H.bFeint) { EXPECT(H.Lead >= FeintReveal + 0.35 && H.FeintAs != H.Family); }
			if (H.Family == EAttackFamily::Thrust) { EXPECT(H.Lead >= 0.70); } // guard cannot save you
		}
	}
}

TEST(DirectorVariesAndRespectsThePhase)
{
	for (int Phase = 1; Phase <= 3; ++Phase)
	{
		FEnemyDirector D(7);
		std::vector<int> Ids;
		for (int I = 0; I < 3000; ++I)
		{
			const FPattern& P = D.Choose(Phase);
			EXPECT(P.FromPhase <= Phase);
			for (size_t Back = 1; Back <= 3 && Back <= Ids.size(); ++Back) { EXPECT(Ids[Ids.size() - Back] != P.Id); }
			Ids.push_back(P.Id);
		}
		for (const FPattern& P : RoninPatterns())
		{
			const auto Count = std::count(Ids.begin(), Ids.end(), P.Id);
			if (P.FromPhase <= Phase) { EXPECT(Count > 30 && Count <= 3000 * 0.28); }
		}
	}
}

struct FBotInput { double Time; EDir Flick; }; // None is a tap
struct FBotResult { bool bWon = false; bool bLost = false; double End = 0; double Health = 0; std::vector<double> Trace; int Interrupts = 0; bool bPlanKept = true; std::set<int> Phases; };

// A bot that sees attacks only when they are planned and answers with Offset seconds of error.
static FBotResult Play(unsigned Seed, int Fps, bool bAnswer, bool bCounter, double Offset, double MashInterval = 0)
{
	FDuel Duel(Seed);
	std::vector<FBotInput> Inputs;
	std::vector<FPlannedHit> Plans;
	if (MashInterval > 0) { for (double T = 0.5; T < 200; T += MashInterval) { Inputs.push_back({T, EDir(1 + int(Seed) % 4)}); } }
	FBotResult R;
	for (int F = 1; F <= 200 * Fps && !Duel.IsOver(); ++F)
	{
		const double Now = double(F) / Fps;
		std::stable_sort(Inputs.begin(), Inputs.end(), [](const auto& A, const auto& B) { return A.Time < B.Time; });
		while (!Inputs.empty() && Inputs[0].Time <= Now)
		{
			const auto In = Inputs[0];
			Inputs.erase(Inputs.begin());
			if (In.Flick == EDir::None) { Duel.Tap(In.Time); } else { Duel.Flick(In.Flick, In.Time, In.Time); }
		}
		for (const FDuelEvent& E : Duel.Advance(Now))
		{
			R.Trace.insert(R.Trace.end(), {double(E.Type), E.Time, double(E.Player.Type)});
			R.Phases.insert(E.Phase);
			if (E.Type == EDuelEvent::AttackPlanned)
			{
				Plans.push_back(E.Hit);
				if (bAnswer) { Inputs.push_back({E.Hit.ContactTime + Offset, MakeAttack(E.Hit.Family, 0, 0).Answer}); }
				if (bCounter && E.Hit.Index == E.Hit.Count - 1) { Inputs.push_back({E.Hit.ContactTime + 0.10, EDir::None}); }
			}
			if (E.Type == EDuelEvent::EnemyBroken) { Inputs.clear(); } // his attacks are gone; a leftover flick would be a strike
			if (E.Type == EDuelEvent::EnemyBroken && bCounter) { Inputs.push_back({E.Time + 0.45, EDir::None}); }
			if (E.Type == EDuelEvent::AttackInterrupted) { ++R.Interrupts; }
			if (E.Type == EDuelEvent::Player && E.Player.Type == ECombatEvent::Defended)
			{
				const auto Plan = std::find_if(Plans.begin(), Plans.end(), [&](const auto& P) { return P.Id == E.Player.Defense.Attack.Id; });
				R.bPlanKept = R.bPlanKept && Plan != Plans.end() && Near(Plan->ContactTime, E.Player.Defense.Attack.ContactTime)
					&& MakeAttack(Plan->Family, 0, 0).Answer == E.Player.Defense.Attack.Answer;
			}
			R.bWon = R.bWon || E.Type == EDuelEvent::Victory;
			R.bLost = R.bLost || E.Type == EDuelEvent::Defeat;
			R.End = E.Time;
		}
	}
	R.Health = Duel.GetPlayer().GetHealth();
	return R;
}

TEST(SkilledPlayerWinsAllThreePhasesUntouched)
{
	for (unsigned Seed = 1; Seed <= 20; ++Seed)
	{
		const FBotResult R = Play(Seed, 60, true, true, -0.03);
		EXPECT(R.bWon && !R.bLost && Near(R.Health, 100.0));
		EXPECT(R.Phases.count(1) && R.Phases.count(2) && R.Phases.count(3));
		EXPECT(R.End > 20.0 && R.End < 120.0);
	}
}

TEST(DefendingWithoutStrikingNeverWins)
{
	const FBotResult R = Play(3, 60, true, false, -0.03);
	EXPECT(!R.bWon && !R.bLost);
}

TEST(StandingStillLoses)
{
	const FBotResult R = Play(1, 60, false, false, 0);
	EXPECT(R.bLost && R.End < 25.0);
}

TEST(MashingLosesTheRealFight)
{
	for (unsigned Seed = 1; Seed <= 12; ++Seed)
	{
		for (const double Interval : {0.08, 0.15, 0.27, 0.35, 0.5, 0.7}) { const auto R = Play(Seed, 60, false, false, 0, Interval); EXPECT(R.bLost && !R.bWon); }
	}
}

TEST(PlannedAttacksAreNeverChanged)
{
	for (unsigned Seed = 1; Seed <= 20; ++Seed) { EXPECT(Play(Seed, 60, true, true, -0.10).bPlanKept); }
}

TEST(OpensWithTheTaughtSequence)
{
	FDuel Duel(99);
	std::vector<FPlannedHit> Hits;
	for (int F = 1; F < 60 * 14 && !Duel.IsOver(); ++F)
	{
		for (const auto& E : Duel.Advance(F / 60.0)) { if (E.Type == EDuelEvent::AttackPlanned) { Hits.push_back(E.Hit); } }
	}
	EXPECT(Hits.size() >= 4);
	EXPECT(Hits.size() >= 4 && Hits[0].Family == EAttackFamily::Overhead && Hits[1].Family == EAttackFamily::Sweep);
	EXPECT(!Hits.empty() && Hits[0].ContactTime - Hits[0].StartTime >= 1.2);
}

TEST(SameSeedSameInputsSameFightAtAnyFrameRate)
{
	// The bot reacts to what it sees, so give it a fixed plan: replay one fight's inputs.
	for (unsigned Seed = 1; Seed <= 40; ++Seed)
	{
		const auto Run = [Seed](int Fps)
		{
			FDuel Duel(Seed);
			unsigned S = Seed;
			const auto Rand = [&S](int N) { S = S * 1664525u + 1013904223u; return int((S >> 16) % unsigned(N)); };
			double Next = 0.5;
			std::vector<double> Trace;
			for (int F = 1; F <= 30 * Fps; ++F)
			{
				const double Now = double(F) / Fps;
				for (; Next <= Now; Next += 0.1 + Rand(500) / 1000.0)
				{
					const int What = Rand(6);
					if (What == 0) { Duel.BeginGuard(Next, Next); }
					else if (What == 1) { Duel.EndGuard(Next); }
					else if (What == 2) { Duel.Tap(Next); }
					else { Duel.Flick(EDir(1 + Rand(4)), Next, Next); }
				}
				for (const auto& E : Duel.Advance(Now)) { Trace.insert(Trace.end(), {double(E.Type), E.Time, double(E.Hit.Id)}); }
			}
			return Trace;
		};
		const auto A = Run(120), B = Run(7), C = Run(60);
		const auto Same = [](const auto& X, const auto& Y) { return std::equal(X.begin(), X.end(), Y.begin(), Y.end(), [](double P, double Q) { return Near(P, Q, 1e-5); }); };
		EXPECT(A.size() > 20 && Same(A, B) && Same(A, C));
	}
}

RUN_ALL_TESTS()
