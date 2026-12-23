#include "Logic/Duel.h"
#include "TestSupport.h"

#include <cmath>

using namespace Deathless;

using EDir = ESwipeDirection;
using EMove = EDrawnMove;
using FPath = std::vector<FStrokePoint>;
using FCorners = std::vector<std::pair<double, double>>;

// A shaky hand joins the corners.
static FPath Hand(const FCorners& C, double Size, unsigned Seed = 1, double Wobble = 0.015)
{
	const double Phase = Seed * 1.7;
	FPath Path;
	for (int I = 0; I <= 120; ++I)
	{
		const double U = I / 120.0 * double(C.size() - 1);
		const size_t K = std::min(size_t(U), C.size() - 2);
		const double F = U - double(K);
		Path.push_back({I * 0.008, Size * (C[K].first + (C[K + 1].first - C[K].first) * F + Wobble * std::sin(U * 5 + Phase)), Size * (C[K].second + (C[K + 1].second - C[K].second) * F + Wobble * std::cos(U * 4 + Phase))});
	}
	return Path;
}

static FCorners Loops(double Turns, double Grow = 0.0)
{
	FCorners P;
	for (int I = 0; I <= int(Turns * 24); ++I) { const double A = I * 6.2832 / 24, R = 0.5 + Grow * I / 24; P.push_back({R * std::cos(A), R * std::sin(A)}); }
	return P;
}

static FCorners Star()
{
	FCorners P;
	for (int I = 0; I <= 5; ++I) { const double A = 1.5708 + I * 4 * 3.14159 / 5; P.push_back({0.5 * std::cos(A), 0.5 * std::sin(A)}); }
	return P;
}

static FCorners Infinity()
{
	FCorners P;
	for (int I = 0; I <= 48; ++I) { const double A = 1.5708 + I * 6.2832 / 48; const double K = 0.6 / (1.0 + std::sin(A) * std::sin(A)); P.push_back({K * std::cos(A), K * std::sin(A) * std::cos(A)}); }
	return P;
}

static int Spins(const FDrawing& D) { int N = 0; for (int I = 0; I < D.Count; ++I) { N += D.Moves[size_t(I)].Kind == EMove::Spin; } return N; }

// The number of moves and spins, read from ten different hands.
static bool Reads(const FCorners& C, int Moves, int InSpins, double Size = 0.5)
{
	int Wrong = 0;
	for (unsigned Seed = 1; Seed <= 10; ++Seed) { const FDrawing D = ReadDrawing(Hand(C, Size, Seed)); Wrong += D.Count != Moves || Spins(D) != InSpins; }
	return Wrong <= 1;
}

TEST(EachSegmentBecomesACutAndEachLoopASpin)
{
	EXPECT(Reads({{0, 0}, {1, 0}}, 1, 0));
	EXPECT(Reads({{0, 1}, {0.5, 0}, {1, 1}}, 2, 0));
	EXPECT(Reads({{0, 0}, {1, 0}, {0.5, 0.87}, {0, 0}}, 3, 0));
	EXPECT(Reads({{0, 0}, {1, 0}, {1, 1}, {0, 1}, {0, 0}}, 4, 0));
	EXPECT(Reads(Star(), 5, 0));
	EXPECT(Reads(Loops(1.0), 1, 1));
	EXPECT(Reads(Loops(2.0, 0.15), 2, 2));
	EXPECT(Reads(Infinity(), 2, 2));
}

TEST(CutsFollowTheAnglesThatWereDrawn)
{
	for (double Angle = -3.0; Angle < 3.1; Angle += 0.3)
	{
		const FDrawing D = ReadDrawing(Hand({{0, 0}, {std::cos(Angle), std::sin(Angle)}}, 0.4, 2, 0.0));
		EXPECT(D.Count == 1 && std::abs(D.Moves[0].Angle - Angle) < 0.1);
	}
}

TEST(BiggerAndRicherDrawingsArePowerful)
{
	const FCorners Line{{0, 0}, {1, 0}};
	const auto Tier = [](const FCorners& C, double Size) { return ReadDrawing(Hand(C, Size)).Tier; };
	EXPECT(Tier(Line, 0.12) == 1);
	EXPECT(Tier(Line, 0.8) > Tier(Line, 0.3));
	EXPECT(Tier(Star(), 0.3) > Tier(Line, 0.3));
	EXPECT(Tier(Star(), 0.9) == 5);
	double Last = -1.0;
	for (double Size = 0.05; Size < 1.5; Size += 0.05) { const double P = ReadDrawing(Hand(Star(), Size)).Power; EXPECT(P >= Last - 1e-9 && P <= 1.0); Last = P; }
}

TEST(NoDrawingIsEverRefused)
{
	unsigned Seed = 7;
	const auto Random = [&Seed] { Seed = Seed * 1664525u + 1013904223u; return double(Seed >> 8) / 16777216.0; };
	for (int I = 0; I < 400; ++I)
	{
		FCorners C;
		for (int K = 0; K < 2 + I % 30; ++K) { C.push_back({Random(), Random()}); }
		const FPath Path = Hand(C, 0.1 + Random());
		const FDrawing D = ReadDrawing(Path);
		EXPECT(D.Count >= 1 && D.Count <= FDrawing::MaxMoves && D.Tier >= 1 && D.Tier <= 5);
		FPlayerCombat P;
		P.Draw(D, 1.0, 1.5);
		int Landed = 0;
		for (const auto& E : P.Advance(6.0)) { Landed += E.Type == ECombatEvent::StrikeLanded; }
		EXPECT(Landed == D.Count); // every part of it is performed
	}
}

static FDrawing Big() { return ReadDrawing(Hand(Star(), 0.9)); }

TEST(BetterDrawingsHitHarderButCommitLonger)
{
	const FDrawing Small = ReadDrawing(Hand({{0, 0}, {1, 0}}, 0.12));
	for (const EStrikeKind Kind : {EStrikeKind::Attack, EStrikeKind::Counter, EStrikeKind::Punish})
	{
		const auto A = ComputeStrikeEffect(Kind, EEnemyStance::Recovering, Small), B = ComputeStrikeEffect(Kind, EEnemyStance::Recovering, Big());
		EXPECT(B.Damage * Big().Count > 1.8 * A.Damage * Small.Count);
		EXPECT(StrikeTiming(Kind, Big()).FreeFrom > StrikeTiming(Kind, Small).FreeFrom + 0.3);
	}
	const FDrawing Tapped;
	EXPECT(Near(ComputeStrikeEffect(EStrikeKind::Attack, EEnemyStance::Recovering, Tapped).Damage, 10.0));
}

TEST(APowerfulDrawingSmashesAnySeal)
{
	const auto Try = [](const FDrawing& D)
	{
		FPlayerCombat P;
		FIncomingAttack A;
		A.Id = 1;
		A.ContactTime = 3.0;
		A.Sigil = EStrokeShape::Vee;
		A.bGuardable = false;
		P.AddAttack(A);
		P.Draw(D, 1.5, 2.0);
		for (const auto& E : P.Advance(4.0)) { if (E.Type == ECombatEvent::Defended) { return E.Defense.Result; } }
		return EDefenseResult::Hit;
	};
	EXPECT(Try(ReadDrawing(Hand({{0, 1}, {0.45, 0}, {0.9, 1}}, 0.3))) == EDefenseResult::PerfectDeflect); // copying is still best
	EXPECT(Try(Big()) == EDefenseResult::GoodDeflect);
	EXPECT(Try(ReadDrawing(Hand(Loops(1.0), 0.2))) == EDefenseResult::Hit);
}

TEST(AGreatCounterIsNotCutShort)
{
	// He is driven back while it lands: the whole drawing plays out before his next attack.
	for (unsigned Seed = 1; Seed <= 20; ++Seed)
	{
		FDuel Duel(Seed);
		int Landed = 0, Hurt = 0, Begun = 0;
		bool bSwinging = false;
		double Until = 0.0, DrawAt = 1e9;
		std::vector<std::pair<double, EDir>> Flicks;
		for (double T = 0; T < 12 && Until == 0.0; T += 0.01)
		{
			for (const auto& F : Flicks) { if (std::abs(F.first - T) < 0.0051) { Duel.Flick(F.second, T, T); } }
			if (T >= DrawAt) { Duel.Draw(Big(), T - 0.6, T); DrawAt = 1e9; }
			for (const auto& E : Duel.Advance(T))
			{
				if (E.Type == EDuelEvent::AttackPlanned) { Flicks.push_back({E.Hit.ContactTime, MakeAttack(E.Hit.Family, 0, 0).Answer}); }
				if (E.Type == EDuelEvent::Player && E.Player.Type == ECombatEvent::Defended && E.Player.Defense.Result == EDefenseResult::PerfectDeflect && DrawAt > 1e8 && Landed == 0) { DrawAt = T + 0.7; }
				bSwinging |= E.Type == EDuelEvent::Player && E.Player.Type == ECombatEvent::StrikeStarted;
				Begun += bSwinging && Until == 0.0 && E.Type == EDuelEvent::AttackPlanned;
				if (E.Type == EDuelEvent::StrikeResolved) { if (++Landed == Big().Count) { Until = T; } }
				if (E.Type == EDuelEvent::Player && E.Player.Type == ECombatEvent::Defended && E.Player.Defense.Result == EDefenseResult::Hit) { ++Hurt; }
			}
		}
		EXPECT(Until > 0.0 && Hurt == 0 && Begun == 0);
	}
}

TEST(EndlessScribblingStillLoses)
{
	unsigned Seed = 3;
	const auto Random = [&Seed] { Seed = Seed * 1664525u + 1013904223u; return double(Seed >> 8) / 16777216.0; };
	int Wins = 0;
	for (unsigned Fight = 1; Fight <= 60; ++Fight)
	{
		FDuel Duel(Fight);
		const double Every = 0.4 + 0.1 * (Fight % 10);
		bool bLost = false;
		for (double T = 1.0; T < 90 && !Duel.IsOver(); T += Every)
		{
			FCorners C;
			for (int K = 0; K < 2 + int(Random() * 8); ++K) { C.push_back({Random(), Random()}); }
			Duel.Draw(ReadDrawing(Hand(C, 0.9)), T - Every, T);
			for (const auto& E : Duel.Advance(T + Every * 0.99)) { bLost |= E.Type == EDuelEvent::Defeat; }
		}
		Wins += !bLost;
	}
	if (Wins) { std::printf("    %d of 60\n", Wins); }
	EXPECT(Wins == 0);
}

RUN_ALL_TESTS()
