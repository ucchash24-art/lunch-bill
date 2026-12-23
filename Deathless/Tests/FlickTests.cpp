// Flick combat: the sword moves with the finger, flicks chain, and mashing still loses.
#include "Logic/Duel.h"
#include "TestSupport.h"

#include <cmath>

using namespace Deathless;

using EDir = ESwipeDirection;
using EKind = EStrokeEventKind;
using EType = ECombatEvent;
using FEvents = FStrokeInput::FEvents;

static FStrokeInput Live() { FStrokeConfig C; C.bLive = true; return FStrokeInput(C); }

// Moves a finger through some corners at a steady speed (screen short sides per second).
static FEvents Trace(FStrokeInput& Input, const std::vector<std::pair<double, double>>& C, double Speed, double Start = 1.0, bool bLift = true)
{
	FEvents All;
	const auto Add = [&All](const FEvents& E) { All.insert(All.end(), E.begin(), E.end()); };
	double T = Start;
	Add(Input.Press(0, T, C[0].first, C[0].second));
	for (size_t K = 1; K < C.size(); ++K)
	{
		const double L = std::hypot(C[K].first - C[K - 1].first, C[K].second - C[K - 1].second);
		const int N = std::max(1, int(L / Speed * 120));
		for (int I = 1; I <= N; ++I)
		{
			T += L / Speed / N;
			Add(Input.Move(0, T, C[K - 1].first + (C[K].first - C[K - 1].first) * I / N, C[K - 1].second + (C[K].second - C[K - 1].second) * I / N, false));
		}
	}
	if (bLift) { Add(Input.Release(0, T + 0.005)); }
	return All;
}

static std::vector<std::pair<double, double>> Loop(double R, double Sign)
{
	std::vector<std::pair<double, double>> C;
	for (int I = 0; I <= 40; ++I) { C.push_back({R * std::cos(Sign * I * 0.17), R * std::sin(Sign * I * 0.17)}); }
	return C;
}

static double Off(double A, double B) { return std::abs(std::remainder(A - B, 6.283185307)); }

TEST(AFlickCutsWhileTheFingerIsStillMoving)
{
	for (const double Speed : {0.4, 2.0, 8.0})
	{
		for (int K = 0; K < 16; ++K)
		{
			const double A = K * 0.3927;
			FStrokeInput Input = Live();
			const auto E = Trace(Input, {{0, 0}, {0.4 * std::cos(A), 0.4 * std::sin(A)}}, Speed, 1.0, false);
			EXPECT(E.size() == 1 && E[0].Kind == EKind::Cut && Off(E[0].Drawing.Moves[0].Angle, A) < 0.05);
			EXPECT(!E.empty() && E[0].RecognizedTime - 1.0 <= 0.08 / Speed + 0.01);
			EXPECT(!E.empty() && std::abs(E[0].Drawing.Speed - Speed) < 0.15 * Speed);
		}
	}
}

TEST(ATinyFlickStillCounts)
{
	FStrokeInput Input = Live();
	const auto E = Trace(Input, {{0, 0}, {0, 0.035}}, 1.0);
	EXPECT(E.size() == 1 && E[0].Kind == EKind::Cut && E[0].Direction == EDir::Up);
}

TEST(TurningWithoutLiftingCutsAgain)
{
	FStrokeInput Input = Live();
	const auto E = Trace(Input, {{0, 0}, {0.3, 0}, {0, 0.1}, {0.3, 0.2}, {0.3, -0.2}}, 3.0);
	EXPECT(E.size() == 4 && E[0].Direction == EDir::Right && E[1].Direction == EDir::Left && E[2].Direction == EDir::Right && E[3].Direction == EDir::Down);
}

TEST(ALoopSpinsBeforeTheFingerLifts)
{
	for (const double R : {0.08, 0.15, 0.3})
	{
		for (const double Sign : {-1.0, 1.0})
		{
			FStrokeInput Input = Live();
			int Spins = 0;
			for (const auto& E : Trace(Input, Loop(R, Sign), 4.0, 1.0, false)) { if (E.Kind == EKind::Stroke) { ++Spins; EXPECT(E.Drawing.HasSpin() && E.Drawing.Moves[0].Angle * Sign > 0); } }
			EXPECT(Spins == 1);

			// Finishing the circle is still that spin. A cut here would replace it.
			FStrokeInput Again = Live();
			const auto E = Trace(Again, Loop(R, Sign), 4.0);
			EXPECT(!E.empty() && E.back().Kind == EKind::Stroke);
		}
	}
	FStrokeInput Input = Live();
	std::vector<std::pair<double, double>> Star;
	for (int I = 0; I < 6; ++I) { Star.push_back({0.4 * std::sin(I * 2.5133), 0.4 * std::cos(I * 2.5133)}); }
	int Cuts = 0;
	for (const auto& E : Trace(Input, Star, 4.0)) { EXPECT(E.Kind == EKind::Cut); ++Cuts; }
	EXPECT(Cuts == 5); // corners are cuts, not a loop
}

TEST(ASloppyLoopIsStillALoop)
{
	// Not quite closed, squashed, and sent by a slow phone as only a few points.
	for (const int Points : {8, 12, 24})
	{
		for (int Start = 0; Start < 12; ++Start)
		{
			FStrokeInput Input = Live();
			int Spins = 0;
			const auto At = [&](int I) { const double A = Start * 0.52 + 5.0 * I / Points; return std::pair(0.16 * std::cos(A), 0.12 * std::sin(A)); };
			Input.Press(0, 1.0, At(0).first, At(0).second);
			for (int I = 1; I <= Points; ++I)
			{
				for (const auto& E : Input.Move(0, 1.0 + 0.3 * I / Points, At(I).first, At(I).second, false)) { Spins += E.Kind == EKind::Stroke; }
			}
			EXPECT(Spins == 1);
		}
	}
}

static std::vector<FStrike> Started(const std::vector<FCombatEvent>& Events)
{
	std::vector<FStrike> R;
	for (const auto& E : Events) { if (E.Type == EType::StrikeStarted) { R.push_back(E.Strike); } }
	return R;
}

TEST(TheBladeLandsAlmostAtOnce)
{
	FPlayerCombat P;
	P.Flick(LiveCut(0.0, 3.0), 1.0, 1.02);
	const auto S = Started(P.Advance(1.05));
	EXPECT(S.size() == 1 && Near(S[0].StartTime, 1.02) && S[0].ContactTime - S[0].StartTime <= 0.12);
}

TEST(FlicksChainIntoAFinisher)
{
	FPlayerCombat P;
	for (int I = 0; I < 14; ++I) { P.Flick(LiveCut(I % 2 ? 0.0 : 3.14, 3.0), 1.0 + I * 0.15, 1.0 + I * 0.15); }
	const auto S = Started(P.Advance(6.0));
	EXPECT(S.size() >= 6);
	for (size_t I = 0; I < S.size(); ++I) { EXPECT(S[I].Drawing.Link == int(I % 5) + 1); }
	EXPECT(S.size() >= 6 && S[4].Drawing.Tier == 5 && S[0].Drawing.Tier == 1 && S[5].Drawing.Tier == 1);
	FPlayerCombat Slow;
	for (int I = 0; I < 4; ++I) { Slow.Flick(LiveCut(0.0, 3.0), 1.0 + I, 1.0 + I); }
	for (const auto& K : Started(Slow.Advance(8.0))) { EXPECT(K.Drawing.Link == 1); }
}

TEST(AHardFlickHitsHarder)
{
	const auto Damage = [](double Speed)
	{
		FPlayerCombat P;
		P.Flick(LiveCut(0.0, Speed), 1.0, 1.0);
		const auto S = Started(P.Advance(2.0));
		return ComputeStrikeEffect(S[0].Kind, EEnemyStance::Recovering, S[0].Drawing).Damage;
	};
	EXPECT(Damage(12.0) > 1.2 * Damage(2.0));
}

TEST(ALoopIsOneMovementNotAStringOfCuts)
{
	for (const double Speed : {0.8, 2.0, 5.0})
	{
		FStrokeInput Input = Live();
		int Cuts = 0;
		for (const auto& E : Trace(Input, Loop(0.16, 1.0), Speed)) { Cuts += E.Kind == EKind::Cut; }
		EXPECT(Cuts <= 1);
	}
}

TEST(ASpinIsNeverLostBehindAHeavyCut)
{
	FPlayerCombat P;
	int Link = 0;
	double T = 1.0;
	for (; T < 5.0 && Link < 5; T += 0.01)
	{
		if (std::fmod(T + 0.001, 0.15) < 0.01) { P.Flick(LiveCut(T * 3.0, 3.0), T, T); }
		for (const auto& S : Started(P.Advance(T))) { Link = S.Drawing.Link; }
	}
	EXPECT(Link == 5);
	P.Draw(LiveSpin(1.0), T, T); // right behind the finisher, the longest wait there is
	const auto S = Started(P.Advance(T + 2.0));
	EXPECT(S.size() == 1 && S[0].Drawing.HasSpin());
}

static FIncomingAttack Slash(double Contact)
{
	return MakeAttack(EAttackFamily::SlashRight, 1, Contact);
}

static FPlayerCombatConfig Forgiving() { FPlayerCombatConfig C; C.Defense.bAnyDirection = true; C.CounterSeconds = 0.9; return C; }

TEST(AWholeFlurryIsACounter)
{
	FPlayerCombat P(Forgiving());
	P.AddAttack(Slash(1.0));
	P.Flick(LiveCut(0.0, 3.0), 1.0, 1.0);
	for (int I = 0; I < 14; ++I) { P.Flick(LiveCut(I % 2 ? 0.0 : 3.14, 3.0), 1.2 + I * 0.15, 1.2 + I * 0.15); }
	const auto S = Started(P.Advance(6.0));
	EXPECT(S.size() >= 6);
	double Total = 0;
	for (size_t I = 0; I < S.size() && I < 6; ++I)
	{
		EXPECT(S[I].Kind == (I < 5 ? EStrikeKind::Counter : EStrikeKind::Attack));
		if (I < 5) { Total += ComputeStrikeEffect(S[I].Kind, EEnemyStance::Recovering, S[I].Drawing).Damage; }
	}
	EXPECT(Total > 22.0 && Total < 45.0);
}

TEST(AnyWellTimedFlickDeflectsButMeetingTheBladeIsPerfect)
{
	const auto Result = [](double Angle, double Offset, EAttackFamily Family)
	{
		FPlayerCombat P(Forgiving());
		P.AddAttack(MakeAttack(Family, 1, 1.0));
		P.Flick(LiveCut(Angle, 3.0), 1.0 + Offset, 1.0 + Offset);
		for (const auto& E : P.Advance(3.0)) { if (E.Type == EType::Defended) { return E.Defense.Result; } }
		return EDefenseResult::Hit;
	};
	using R = EDefenseResult;
	EXPECT(Result(0.0, 0.0, EAttackFamily::SlashRight) == R::PerfectDeflect);
	EXPECT(Result(3.14, 0.0, EAttackFamily::SlashRight) == R::GoodDeflect);
	EXPECT(Result(1.57, 0.0, EAttackFamily::SlashRight) == R::GoodDeflect);
	EXPECT(Result(-1.57, -0.05, EAttackFamily::SlashRight) == R::PerfectEvade); // ducking still works
	EXPECT(Result(-1.57, 0.03, EAttackFamily::SlashRight) == R::GoodDeflect);
	EXPECT(Result(3.14, -0.3, EAttackFamily::SlashRight) == R::Hit); // timing always matters
	EXPECT(Result(-1.57, 0.0, EAttackFamily::Thrust) == R::Hit);     // red attacks must be read
}

TEST(FlicksCutASealApart)
{
	const auto Broken = [](int Cuts)
	{
		FPlayerCombat P;
		P.AddAttack(MakeAttack(EAttackFamily::Seal, 1, 3.0));
		for (int I = 0; I < Cuts; ++I) { EXPECT(P.Flick(LiveCut(I * 2.0, 3.0), 2.0 + I * 0.12, 2.0 + I * 0.12).Verdict == (I < 3 ? EAttemptVerdict::Cracked : EAttemptVerdict::Accepted)); }
		for (const auto& E : P.Advance(4.0)) { if (E.Type == EType::Defended) { return E.Defense.Result == EDefenseResult::PerfectDeflect; } }
		return false;
	};
	EXPECT(Broken(4));
	EXPECT(!Broken(3));
}

TEST(ASealCracksFromTheMomentItCanBeSeen)
{
	// In the duel he paints for up to 3 s. Eager flicks must count, not vanish.
	int Seals = 0;
	for (unsigned Seed = 1; Seed <= 20; ++Seed)
	{
		FDuel Duel(Seed);
		double CutAt = 1e9;
		for (double T = 0.01; T < 60 && !Duel.IsOver(); T += 0.01)
		{
			if (T >= CutAt)
			{
				EXPECT(Duel.Flick(LiveCut(0.0, 3.0), T, T).Verdict == EAttemptVerdict::Cracked);
				++Seals;
				CutAt = 1e9;
			}
			for (const auto& E : Duel.Advance(T))
			{
				if (E.Type == EDuelEvent::AttackPlanned && E.Hit.Index == 0 && E.Hit.Sigil != EStrokeShape::None) { CutAt = E.Hit.StartTime + 0.2; }
			}
		}
	}
	EXPECT(Seals > 5);
}

struct FFight { bool bWon = false, bLost = false; double End = 0; int Finishers = 0; };

// Reaction is the timing error of each defence; Every is the pause between free flicks.
static FFight Fight(unsigned Seed, double Reaction, double Every, bool bReads)
{
	FDuel Duel(Seed);
	unsigned R = Seed * 77u + 5u;
	const auto Random = [&R] { R = R * 1664525u + 1013904223u; return double(R >> 8) / 16777216.0; };
	std::vector<FPlannedHit> Plans;
	FFight F;
	double Next = 0.5, OpenUntil = 0;
	for (double T = 0.01; T < 200 && !Duel.IsOver(); T += 0.01)
	{
		if (bReads)
		{
			for (auto& P : Plans)
			{
				if (P.Sigil != EStrokeShape::None) { if (P.ContactTime - T < 1.3 && P.ContactTime > T && T >= Next) { Duel.Flick(LiveCut(Random() * 6, 3.0), T, T); Next = T + 0.15; } }
				else if (P.Id > 0 && T >= P.ContactTime + Reaction) { const auto D = MakeAttack(P.Family, 0, 0).Answer; Duel.Flick(LiveCut(PlainCut(D).Moves[0].Angle, 3.0), T, T); P.Id = -1; }
			}
			if (T < OpenUntil && T >= Next) { Duel.Flick(LiveCut(Random() * 6, 3.0), T, T); Next = T + Every; }
		}
		else if (T >= Next) { Duel.Flick(LiveCut(Random() * 6.28, 3.0), T, T); Next = T + Every * (0.7 + 0.6 * Random()); }
		for (const auto& E : Duel.Advance(T))
		{
			if (E.Type == EDuelEvent::AttackPlanned) { if (E.Hit.Index == 0) { Plans.clear(); OpenUntil = 0; } Plans.push_back(E.Hit); }
			if (E.Type == EDuelEvent::Player && E.Player.Type == EType::Defended && E.Player.Defense.Result == EDefenseResult::PerfectDeflect && Plans.back().ContactTime <= T + 0.01) { OpenUntil = T + 1.6; Next = T + 0.2; }
			if (E.Type == EDuelEvent::EnemyBroken) { Plans.clear(); OpenUntil = T + 1.5; Next = T + 0.5; }
			if (E.Type == EDuelEvent::PhaseWon) { OpenUntil = 0; }
			F.Finishers += E.Type == EDuelEvent::StrikeResolved && E.Player.Strike.Drawing.Link == 5;
			F.bWon |= E.Type == EDuelEvent::Victory;
			F.bLost |= E.Type == EDuelEvent::Defeat;
			F.End = E.Time;
		}
	}
	return F;
}

TEST(ReadingHimWinsAndFlurriesLand)
{
	for (unsigned Seed = 1; Seed <= 20; ++Seed)
	{
		const FFight F = Fight(Seed, -0.02, 0.17, true);
		EXPECT(F.bWon && F.Finishers >= 3 && F.End > 20 && F.End < 120);
	}
}

TEST(FlickingWithoutLookingLoses)
{
	int Wins = 0;
	for (unsigned Seed = 1; Seed <= 40; ++Seed)
	{
		for (const double Every : {0.08, 0.12, 0.18, 0.25, 0.35, 0.5, 0.8}) { Wins += !Fight(Seed, 0, Every, false).bLost; }
	}
	if (Wins) { std::printf("    %d of 280\n", Wins); }
	EXPECT(Wins <= 11); // 4%: a lucky rhythm may happen, a strategy may not
}

RUN_ALL_TESTS()
