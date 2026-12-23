// Footwork: one thumb moves, the other cuts. Stepping past a blow leaves him facing the wrong way.
#include "Logic/Duel.h"
#include "TestSupport.h"

#include <cmath>
#include <utility>

using namespace Deathless;

using EDir = ESwipeDirection;
using EType = ECombatEvent;
using F = EAttackFamily;
using R = EDefenseResult;

static FStrokeInput Live() { FStrokeConfig C; C.bLive = true; return FStrokeInput(C); }

static std::vector<FStrokeEvent> Drag(FStrokeInput& Input, bool bFeet, const std::vector<std::pair<double, double>>& Points)
{
	std::vector<FStrokeEvent> All;
	const auto Add = [&All](const std::vector<FStrokeEvent>& E) { All.insert(All.end(), E.begin(), E.end()); };
	double T = 1.0;
	Add(Input.Press(0, T, Points[0].first, Points[0].second, bFeet));
	for (size_t I = 1; I < Points.size(); ++I) { T += 0.016; Add(Input.Move(0, T, Points[I].first, Points[I].second, false)); }
	Add(Input.Release(0, T + 0.01));
	return All;
}

static FPlayerCombatConfig DuelRules() { return FDuelConfig().Player; }

TEST(AFootFingerStepsAndNeverCuts)
{
	const std::pair<EDir, std::pair<double, double>> Ways[] = {{EDir::Left, {-1, 0.3}}, {EDir::Right, {1, -0.3}}, {EDir::Up, {0.2, 1}}, {EDir::Down, {0, -1}}};
	for (const auto& [Direction, V] : Ways)
	{
		FStrokeInput Input = Live();
		const auto Events = Drag(Input, true, {{0, 0}, {V.first * 0.04, V.second * 0.04}, {V.first * 0.09, V.second * 0.09}, {V.first * 0.2, V.second * 0.2}});
		EXPECT(Events.size() == 1 && Events[0].Kind == EStrokeEventKind::Step && Events[0].Direction == Direction);
	}
	FStrokeInput Input = Live();
	const auto Sword = Drag(Input, false, {{0, 0}, {0.04, 0}, {0.09, 0}, {0.2, 0}});
	EXPECT(Sword.size() == 1 && Sword[0].Kind == EStrokeEventKind::Cut);
}

TEST(SlidingBackWithoutLiftingStepsBack)
{
	FStrokeInput Input = Live();
	const auto Events = Drag(Input, true, {{0, 0}, {0.06, 0}, {0.12, 0}, {0.07, 0}, {0.01, 0}, {-0.05, 0}});
	EXPECT(Events.size() == 2 && Events[0].Direction == EDir::Right && Events[1].Direction == EDir::Left);
}

TEST(ARestingFootThumbDoesNothing)
{
	// Two thumbs are always on the glass. The idle one must not raise the guard, or cut on lifting.
	FStrokeInput Input = Live();
	EXPECT(Input.Press(0, 1.0, 0.1, -0.5, true).empty());
	EXPECT(Input.Tick(2.0).empty());
	EXPECT(Input.Release(0, 2.1).empty());
	Input.Press(0, 3.0, 0.1, -0.5, true);
	EXPECT(Input.Release(0, 3.05).empty());
	// The sword hand can still guard meanwhile.
	Input.Press(0, 4.0, 0.1, -0.5, true);
	Input.Press(1, 4.0, 1.5, -0.5, false);
	EXPECT(Input.Tick(4.3).size() == 1);
}

// Contact is at 2.0. Returns how the attack ended.
static FDefenseOutcome Meet(F Family, EDir Step, double Error)
{
	FPlayerCombat P(DuelRules());
	P.AddAttack(MakeAttack(Family, 1, 2.0));
	P.Step(Step, 2.0 + Error, 2.0 + Error);
	for (const auto& E : P.Advance(3.0)) { if (E.Type == EType::Defended) { return E.Defense; } }
	return {};
}

TEST(SteppingAvoidsWhatTheBladeDoesNotCover)
{
	for (const EDir D : {EDir::Left, EDir::Right})
	{
		for (const F Family : {F::Overhead, F::Thrust, F::LeapSmash}) { EXPECT(Meet(Family, D, -0.05).Result == R::PerfectEvade); }
		for (const F Family : {F::Sweep, F::DrawCut, F::Seal}) { EXPECT(Meet(Family, D, -0.05).Result == R::Hit); } // too wide
	}
	// Step away from the side the blade comes from.
	for (const F Family : {F::SlashRight, F::FallingRight, F::RisingRight})
	{
		EXPECT(Meet(Family, EDir::Left, -0.05).Result == R::PerfectEvade);
		EXPECT(Meet(Family, EDir::Right, -0.05).Result == R::Hit);
		EXPECT(Meet(Family, EDir::Right, -0.05).Reason == EHitReason::WrongDirection);
	}
	for (const F Family : {F::SlashLeft, F::FallingLeft})
	{
		EXPECT(Meet(Family, EDir::Right, -0.05).Result == R::PerfectEvade);
		EXPECT(Meet(Family, EDir::Left, -0.05).Result == R::Hit);
	}
	EXPECT(Meet(F::Sweep, EDir::Up, -0.05).Result == R::PerfectEvade);
	EXPECT(Meet(F::DrawCut, EDir::Down, -0.05).Result == R::PerfectEvade);
}

TEST(SteppingIsTimed)
{
	EXPECT(Meet(F::Overhead, EDir::Left, -0.18).Result == R::Evaded);
	EXPECT(Meet(F::Overhead, EDir::Left, -0.32).Result == R::Hit);
	EXPECT(Meet(F::Overhead, EDir::Left, -0.32).Reason == EHitReason::TooEarly);
	EXPECT(Meet(F::Overhead, EDir::Left, 0.02).Result == R::Hit);
}

TEST(TheSwordCanStillSaveAWrongStep)
{
	FPlayerCombat P(DuelRules());
	P.AddAttack(MakeAttack(F::SlashRight, 1, 2.0));
	EXPECT(P.Step(EDir::Right, 1.9, 1.9).Verdict == EAttemptVerdict::WrongDirection);
	P.Flick(LiveCut(0.0, 3.0), 1.99, 1.99);
	bool bSaved = false;
	for (const auto& E : P.Advance(3.0)) { bSaved |= E.Type == EType::Defended && E.Defense.Result == R::PerfectDeflect; }
	EXPECT(bSaved);
}

TEST(TheSwordNoLongerMovesTheFeet)
{
	// A sideways flick at an overhead is a badly aimed parry, not a surprise sidestep.
	FPlayerCombat P(DuelRules());
	P.AddAttack(MakeAttack(F::Overhead, 1, 2.0));
	P.Flick(LiveCut(0.0, 3.0), 1.98, 1.98);
	for (const auto& E : P.Advance(3.0)) { if (E.Type == EType::Defended) { EXPECT(E.Defense.Result == R::GoodDeflect); } }
}

static std::vector<FCombatEvent> StepsOf(FPlayerCombat& P, double Until)
{
	std::vector<FCombatEvent> Steps;
	for (const auto& E : P.Advance(Until)) { if (E.Type == EType::Stepped) { Steps.push_back(E); } }
	return Steps;
}

TEST(StepsAreInstantButCannotBeSpammed)
{
	FPlayerCombat P(DuelRules());
	for (int I = 0; I < 20; ++I) { P.Step(I % 2 ? EDir::Left : EDir::Right, 1.0 + I * 0.05, 1.0 + I * 0.05); }
	const auto Steps = StepsOf(P, 3.0);
	EXPECT(!Steps.empty() && Near(Steps[0].Time, 1.0));
	EXPECT(Steps.size() <= 5);
	for (size_t I = 1; I < Steps.size(); ++I) { EXPECT(Steps[I].Time - Steps[I - 1].Time >= 0.279); }
}

TEST(AStepFollowsTheCutThatHasLanded)
{
	FPlayerCombat P(DuelRules());
	P.Flick(LiveCut(0.0, 3.0), 1.0, 1.0); // lands at 1.11, recovers at 1.28
	P.Step(EDir::Right, 1.05, 1.05);
	const auto Steps = StepsOf(P, 1.5);
	EXPECT(Steps.size() == 1 && Near(Steps[0].Time, 1.11));

	// The run of cuts goes on through the step.
	P.Flick(LiveCut(1.0, 3.0), 1.5, 1.5);
	int Link = 0;
	for (const auto& E : P.Advance(2.0)) { if (E.Type == EType::StrikeStarted) { Link = E.Strike.Drawing.Link; } }
	EXPECT(Link == 0 || Link == 1);
	FPlayerCombat Q(DuelRules());
	Q.Flick(LiveCut(0.0, 3.0), 1.0, 1.0);
	Q.Step(EDir::Right, 1.12, 1.12);
	Q.Flick(LiveCut(1.0, 3.0), 1.2, 1.2);
	for (const auto& E : Q.Advance(2.0)) { if (E.Type == EType::StrikeStarted) { Link = E.Strike.Drawing.Link; } }
	EXPECT(Link == 2);
}

TEST(AFinisherCannotBeSteppedOutOf)
{
	FPlayerCombat Q(DuelRules());
	double T = 1.0;
	double Free = 0;
	for (int I = 0; I < 5; ++I)
	{
		Q.Flick(LiveCut(I * 2.0, 3.0), T, T);
		for (const auto& E : Q.Advance(T + 0.02)) { if (E.Type == EType::StrikeStarted) { EXPECT(E.Strike.Drawing.Link == I + 1); Free = E.Time + StrikeTiming(E.Strike.Kind, E.Strike.Drawing).FreeFrom; } }
		T += I < 4 ? 0.5 : 0;
	}
	Q.Step(EDir::Left, Free - 0.1, Free - 0.1);
	const auto Steps = StepsOf(Q, Free + 1);
	EXPECT(Steps.size() == 1 && Near(Steps[0].Time, Free));
}

// Plays to his first overhead, which lands at 3.0.
static FDuel ToFirstBlow(double& Contact)
{
	FDuel Duel(1);
	for (double T = 0.01; T < 5; T += 0.01)
	{
		for (const auto& E : Duel.Advance(T)) { if (E.Type == EDuelEvent::AttackPlanned) { Contact = E.Hit.ContactTime; return Duel; } }
	}
	return Duel;
}

TEST(SteppingPastABlowPutsYouBesideHim)
{
	double C = 0;
	FDuel Duel = ToFirstBlow(C);
	Duel.Step(EDir::Right, C - 0.05, C - 0.05);
	Duel.Advance(C);
	EXPECT(Duel.GetFlank() == 1);
	Duel.Advance(C + 0.5);
	EXPECT(Duel.GetFlank() == 1); // still recovering
	Duel.Advance(C + 1.2);
	EXPECT(Duel.GetFlank() == 0); // he has turned round

	FDuel Back = ToFirstBlow(C);
	Back.Step(EDir::Left, C - 0.05, C - 0.05);
	Back.Advance(C);
	EXPECT(Back.GetFlank() == -1);
	Back.Step(EDir::Right, C + 0.35, C + 0.35);
	Back.Advance(C + 0.4);
	EXPECT(Back.GetFlank() == 0); // stepped back in front of him
}

TEST(HeFollowsYouUntilHeCommits)
{
	double C = 0;
	FDuel Duel = ToFirstBlow(C);
	Duel.Step(EDir::Right, C - 0.9, C - 0.9);
	Duel.Advance(C - 0.5);
	EXPECT(Duel.GetFlank() == 0);
	FDuel Calm(1);
	Calm.Step(EDir::Left, 0.5, 0.5);
	Calm.Advance(0.6);
	EXPECT(Calm.GetFlank() == 0);
}

TEST(CutsFromTheSideHitHarder)
{
	const FDrawing Cut = [] { FDrawing D = LiveCut(0.0, 3.0); D.Link = 1; return D; }();
	for (const EStrikeKind K : {EStrikeKind::Attack, EStrikeKind::Counter, EStrikeKind::Punish})
	{
		const auto Front = ComputeStrikeEffect(K, EEnemyStance::Recovering, Cut), Side = ComputeStrikeEffect(K, EEnemyStance::Recovering, Cut, true);
		EXPECT(Side.Damage >= Front.Damage * 1.3 && Side.EnemyPosture > Front.EnemyPosture);
		EXPECT(ComputeStrikeEffect(K, EEnemyStance::Guarding, Cut, true).Damage > 0.0); // his guard faces the wrong way
	}
	// And the duel uses it.
	const auto Dealt = [&Cut](bool bStep)
	{
		double C = 0, Sum = 0;
		FDuel Duel = ToFirstBlow(C);
		if (bStep) { Duel.Step(EDir::Right, C - 0.18, C - 0.18); } // an ordinary dodge: no punish, only the angle
		else { Duel.Flick(PlainCut(EDir::Down), C - 0.0, C - 0.0); }
		Duel.Flick(Cut, C + 0.3, C + 0.3);
		for (const auto& E : Duel.Advance(C + 0.7)) { if (E.Type == EDuelEvent::StrikeResolved) { EXPECT(E.Flank == (bStep ? 1 : 0)); Sum += E.Strike.Damage; } }
		return Sum;
	};
	EXPECT(Dealt(true) >= 1.9 * Dealt(false) && Dealt(false) > 0);
}

struct FResult { bool bWon = false, bLost = false; double End = 0; int Flanks = 0, Hits = 0; };

// bReads: steps past every blow that allows it, deflects the rest. Otherwise steps and flicks at random.
static FResult Fight(unsigned Seed, bool bReads, double StepEvery, double CutEvery)
{
	FDuel Duel(Seed);
	unsigned Bits = Seed * 91u + 7u;
	const auto Random = [&Bits] { Bits = Bits * 1664525u + 1013904223u; return double(Bits >> 8) / 16777216.0; };
	std::vector<FPlannedHit> Plans;
	FResult Out;
	double NextStep = 0.4, NextCut = 0.5, OpenUntil = 0;
	for (double T = 0.01; T < 200 && !Duel.IsOver(); T += 0.01)
	{
		if (bReads)
		{
			for (auto& P : Plans)
			{
				if (P.Sigil != EStrokeShape::None) { if (P.ContactTime - T < 1.3 && P.ContactTime > T && T >= NextCut) { Duel.Flick(LiveCut(Random() * 6, 3.0), T, T); NextCut = T + 0.15; } continue; }
				if (P.Id <= 0 || T < P.ContactTime - 0.06) { continue; }
				P.Id = -1;
				const FIncomingAttack A = MakeAttack(P.Family, 0, 0);
				const unsigned Ways = A.EvadeDirections | A.StepDirections;
				if (Ways & DirectionBit(EDir::Right)) { Duel.Step(EDir::Right, T, T); }
				else if (Ways & DirectionBit(EDir::Left)) { Duel.Step(EDir::Left, T, T); }
				else { Duel.Flick(PlainCut(A.Answer), T, T); }
			}
			if (T < OpenUntil && T >= NextCut) { Duel.Flick(LiveCut(Random() * 6, 3.0), T, T); NextCut = T + CutEvery; }
		}
		else
		{
			if (T >= NextStep) { const EDir D = Random() < 0.5 ? EDir::Left : EDir::Right; Duel.Step(D, T, T); NextStep = T + StepEvery * (0.7 + 0.6 * Random()); }
			if (T >= NextCut) { Duel.Flick(LiveCut(Random() * 6.28, 3.0), T, T); NextCut = T + CutEvery * (0.7 + 0.6 * Random()); }
		}
		for (const auto& E : Duel.Advance(T))
		{
			if (E.Type == EDuelEvent::AttackPlanned) { if (E.Hit.Index == 0) { Plans.clear(); OpenUntil = 0; } Plans.push_back(E.Hit); }
			if (E.Type == EDuelEvent::Player && E.Player.Type == EType::Defended)
			{
				Out.Hits += E.Player.Defense.Result == R::Hit;
				if (E.Player.Defense.Result != R::Hit && !Plans.empty() && Plans.back().ContactTime <= T + 0.01) { OpenUntil = T + 1.6; NextCut = T + 0.1; }
			}
			if (E.Type == EDuelEvent::EnemyBroken) { Plans.clear(); OpenUntil = T + 1.5; NextCut = T + 0.5; }
			if (E.Type == EDuelEvent::PhaseWon) { OpenUntil = 0; }
			Out.Flanks += E.Type == EDuelEvent::StrikeResolved && E.Flank != 0;
			Out.bWon |= E.Type == EDuelEvent::Victory;
			Out.bLost |= E.Type == EDuelEvent::Defeat;
			Out.End = E.Time;
		}
	}
	return Out;
}

TEST(AFootworkFighterWins)
{
	double Longest = 0, Shortest = 1e9;
	for (unsigned Seed = 1; Seed <= 20; ++Seed)
	{
		const FResult X = Fight(Seed, true, 0, 0.17);
		EXPECT(X.bWon && X.Flanks >= 10);
		Longest = std::max(Longest, X.End);
		Shortest = std::min(Shortest, X.End);
	}
	if (Shortest <= 20 || Longest >= 120) { std::printf("    %.0f to %.0f s\n", Shortest, Longest); }
	EXPECT(Shortest > 20 && Longest < 120);
}

TEST(DancingWithoutLookingLoses)
{
	int Wins = 0, Played = 0;
	for (unsigned Seed = 1; Seed <= 40; ++Seed)
	{
		for (const double StepEvery : {0.15, 0.3, 0.45, 0.7}) { for (const double CutEvery : {0.12, 0.3, 0.8}) { ++Played; Wins += !Fight(Seed, false, StepEvery, CutEvery).bLost; } }
	}
	if (Wins) { std::printf("    %d of %d\n", Wins, Played); }
	EXPECT(Wins <= Played * 4 / 100);
}

RUN_ALL_TESTS()
