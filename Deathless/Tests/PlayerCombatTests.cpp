#include "Logic/PlayerCombat.h"
#include "TestSupport.h"

#include <algorithm>
#include <iterator>

using namespace Deathless;

using EDir = ESwipeDirection;
using EType = ECombatEvent;
using EKind = EStrikeKind;
using FEvents = std::vector<FCombatEvent>;

static FIncomingAttack Overhead(int Id, double Contact)
{
	FIncomingAttack A;
	A.Id = Id;
	A.ContactTime = Contact;
	A.EvadeDirections = DirectionBit(EDir::Left) | DirectionBit(EDir::Right);
	return A;
}

static FEvents Of(const FEvents& Events, EType Type)
{
	FEvents Found;
	for (const auto& E : Events) { if (E.Type == Type) { Found.push_back(E); } }
	return Found;
}

static FCombatEvent First(const FEvents& Events, EType Type)
{
	const FEvents Found = Of(Events, Type);
	EXPECT(!Found.empty());
	return Found.empty() ? FCombatEvent{} : Found[0];
}

TEST(TapStartsAnAttackThatLandsLater)
{
	FPlayerCombat P;
	P.Tap(1.0);
	const auto E = P.Advance(2.0);
	const FStrikeTiming T = StrikeTiming(EKind::Attack);
	EXPECT(First(E, EType::StrikeStarted).Strike.Kind == EKind::Attack);
	EXPECT(Near(First(E, EType::StrikeStarted).Time, 1.0));
	EXPECT(Near(First(E, EType::StrikeLanded).Time, 1.0 + T.Contact));
}

TEST(FlickWithNothingIncomingIsADirectionalAttack)
{
	FPlayerCombat P;
	P.Flick(EDir::Left, 1.0, 1.03);
	const auto S = First(P.Advance(2.0), EType::StrikeStarted);
	EXPECT(S.Strike.Direction == EDir::Left && Near(S.Time, 1.03));
}

TEST(FlickAtAnIncomingAttackDefendsAndDoesNotAttack)
{
	FPlayerCombat P;
	P.AddAttack(Overhead(1, 1.0));
	P.Flick(EDir::Up, 0.98, 0.98);
	const auto E = P.Advance(2.0);
	EXPECT(First(E, EType::Defended).Defense.Result == EDefenseResult::PerfectDeflect);
	EXPECT(Of(E, EType::StrikeStarted).empty());
}

TEST(TapAfterAPerfectDeflectIsACounter)
{
	FPlayerCombat P;
	P.AddAttack(Overhead(1, 1.0));
	P.Flick(EDir::Up, 0.98, 0.98);
	P.Tap(1.2);
	P.Tap(1.55); // still inside the 0.6 s opening, but it is spent
	const auto S = Of(P.Advance(3.0), EType::StrikeStarted);
	EXPECT(S.size() == 2 && S[0].Strike.Kind == EKind::Counter && S[1].Strike.Kind == EKind::Attack);
}

TEST(TapTooSoonStillBecomesTheCounter)
{
	FPlayerCombat P; // deflect then tap, both before the blades have even met
	P.AddAttack(Overhead(1, 1.0));
	P.Flick(EDir::Up, 0.93, 0.93);
	P.Tap(0.96);
	const auto S = First(P.Advance(2.0), EType::StrikeStarted);
	EXPECT(S.Strike.Kind == EKind::Counter && Near(S.Time, 1.0));
}

TEST(GoodDeflectGivesNoCounter)
{
	FPlayerCombat P;
	P.AddAttack(Overhead(1, 1.0));
	P.Flick(EDir::Up, 0.88, 0.88);
	P.Tap(1.1);
	EXPECT(First(P.Advance(2.0), EType::StrikeStarted).Strike.Kind == EKind::Attack);
}

TEST(CounterOpeningExpires)
{
	FPlayerCombat P;
	P.AddAttack(Overhead(1, 1.0));
	P.Flick(EDir::Up, 0.98, 0.98);
	P.Tap(1.7);
	EXPECT(First(P.Advance(3.0), EType::StrikeStarted).Strike.Kind == EKind::Attack);
}

TEST(PerfectEvadeOpensAPunishEvenWhileLanding)
{
	FPlayerCombat P;
	P.AddAttack(Overhead(1, 1.0));
	P.Flick(EDir::Left, 0.95, 0.95);
	P.Tap(1.05);
	const auto S = First(P.Advance(2.0), EType::StrikeStarted);
	EXPECT(S.Strike.Kind == EKind::Punish && Near(S.Time, 1.05));
}

TEST(FlickDuringAnOpeningAimsTheCounter)
{
	FPlayerCombat P;
	P.AddAttack(Overhead(1, 1.0));
	P.Flick(EDir::Up, 0.98, 0.98);
	P.Flick(EDir::Right, 1.2, 1.2);
	const auto S = First(P.Advance(2.0), EType::StrikeStarted);
	EXPECT(S.Strike.Kind == EKind::Counter && S.Strike.Direction == EDir::Right);
}

TEST(DeathblowOutranksEverything)
{
	FPlayerCombat P;
	P.AddAttack(Overhead(1, 1.0));
	P.Flick(EDir::Up, 0.98, 0.98);
	P.Advance(1.0);
	P.OpenDeathblow(1.0, 3.0);
	P.Tap(1.1);
	EXPECT(First(P.Advance(2.5), EType::StrikeStarted).Strike.Kind == EKind::Deathblow);
}

TEST(EarlySecondTapIsBufferedNotLost)
{
	FPlayerCombat P;
	const double Free = StrikeTiming(EKind::Attack).FreeFrom;
	P.Tap(1.0);
	P.Tap(1.0 + Free - 0.1);
	const auto S = Of(P.Advance(3.0), EType::StrikeStarted);
	EXPECT(S.size() == 2 && Near(S[1].Time, 1.0 + Free));
	EXPECT(S.size() == 2 && S[0].Strike.Chain == 1 && S[1].Strike.Chain == 2);
}

TEST(MashingTapDoesNotQueueUpAttacks)
{
	FPlayerCombat P;
	for (int I = 0; I < 20; ++I) { P.Tap(1.0 + I * 0.02); } // ends at 1.38
	EXPECT(Of(P.Advance(5.0), EType::StrikeStarted).size() == 2);
}

TEST(ChainRestartsAfterAPause)
{
	FPlayerCombat P;
	P.Tap(1.0);
	P.Tap(3.0);
	const auto S = Of(P.Advance(5.0), EType::StrikeStarted);
	EXPECT(S.size() == 2 && S[1].Strike.Chain == 1);
}

TEST(AttackCanTurnIntoADeflectOnlyBeforeItCommits)
{
	{
		FPlayerCombat P;
		P.AddAttack(Overhead(1, 1.1));
		P.Tap(1.0);
		EXPECT(P.Flick(EDir::Up, 1.05, 1.05).Verdict == EAttemptVerdict::Accepted);
		const auto E = P.Advance(2.0);
		EXPECT(Of(E, EType::StrikeStopped).size() == 1 && Of(E, EType::StrikeLanded).empty());
		EXPECT(First(E, EType::Defended).Defense.Result == EDefenseResult::PerfectDeflect);
	}
	{
		FPlayerCombat P;
		P.AddAttack(Overhead(1, 1.15));
		P.Tap(1.0);
		EXPECT(P.Flick(EDir::Up, 1.12, 1.12).Verdict == EAttemptVerdict::Busy);
		const auto D = First(P.Advance(2.0), EType::Defended).Defense;
		EXPECT(D.Reason == EHitReason::Busy && D.Busy == EBusyReason::Attacking);
	}
}

TEST(BeingHitStopsTheAttackInProgress)
{
	FPlayerCombat P;
	P.AddAttack(Overhead(1, 1.1));
	P.Tap(1.0);
	const auto E = P.Advance(2.0);
	EXPECT(Of(E, EType::StrikeStopped).size() == 1 && Of(E, EType::StrikeLanded).empty());
	EXPECT(Near(P.GetHealth(), 80.0));
}

TEST(AttackThatLandsFirstStillCounts)
{
	FPlayerCombat P;
	const double Contact = StrikeTiming(EKind::Attack).Contact;
	P.AddAttack(Overhead(1, 1.0 + Contact + 0.02));
	P.Tap(1.0);
	const auto E = P.Advance(2.0);
	EXPECT(Of(E, EType::StrikeLanded).size() == 1);
	EXPECT(First(E, EType::Defended).Defense.Result == EDefenseResult::Hit);
}

TEST(BeingHitDoesNotStopYouDefendingTheNextBlow)
{
	FPlayerCombat P;
	P.AddAttack(Overhead(1, 1.1));
	P.AddAttack(Overhead(2, 1.3));
	P.Tap(1.0);
	P.Flick(EDir::Up, 1.28, 1.28);
	const auto D = Of(P.Advance(2.0), EType::Defended);
	EXPECT(D.size() == 2 && D[0].Defense.Result == EDefenseResult::Hit && D[1].Defense.Result == EDefenseResult::PerfectDeflect);
}

TEST(HeldGuardComesBackAfterAttacking)
{
	FPlayerCombat P;
	P.BeginGuard(0.0, 0.0);
	P.Tap(1.0);
	P.AddAttack(Overhead(1, 2.0));
	EXPECT(First(P.Advance(3.0), EType::Defended).Defense.Result == EDefenseResult::Guarded);
}

TEST(BrokenPostureLeavesYouHelplessThenRecovers)
{
	FPlayerCombat P;
	P.BeginGuard(0.0, 0.0);
	FIncomingAttack Heavy = Overhead(1, 1.0);
	Heavy.PostureDamage = 200.0;
	P.AddAttack(Heavy);
	P.AddAttack(Overhead(2, 2.0));
	P.AddAttack(Overhead(3, 3.5));
	P.Tap(1.5);
	const auto E = P.Advance(5.0);
	EXPECT(Near(First(E, EType::PostureBroken).Time, 1.0));
	EXPECT(Of(E, EType::StrikeStarted).empty());
	const auto D = Of(E, EType::Defended);
	EXPECT(D.size() == 3);
	if (D.size() == 3)
	{
		EXPECT(D[1].Defense.Reason == EHitReason::Busy && D[1].Defense.Busy == EBusyReason::PostureBroken);
		EXPECT(D[2].Defense.Result == EDefenseResult::Guarded);
	}
}

TEST(BeingHitWhileBrokenDoesNotCutTheBreakShort)
{
	FPlayerCombat P;
	P.BeginGuard(0.0, 0.0);
	FIncomingAttack Heavy = Overhead(1, 1.0);
	Heavy.PostureDamage = 200.0;
	P.AddAttack(Heavy);
	P.AddAttack(Overhead(2, 1.5));
	P.AddAttack(Overhead(3, 2.5));
	const auto D = Of(P.Advance(5.0), EType::Defended);
	EXPECT(D.size() == 3 && D[2].Defense.Busy == EBusyReason::PostureBroken);
}

TEST(HealingStopsAtFullHealthAndCannotRevive)
{
	FPlayerCombat P;
	P.AddAttack(Overhead(1, 1.0));
	P.Advance(2.0);
	const double Hurt = P.GetHealth();
	P.Heal(2.0, 5.0);
	EXPECT(Hurt < 95.0 && Near(P.GetHealth(), Hurt + 5.0));
	P.Heal(2.1, 500.0);
	EXPECT(Near(P.GetHealth(), 100.0));

	FIncomingAttack Fatal = Overhead(2, 3.0);
	Fatal.Damage = 500.0;
	P.AddAttack(Fatal);
	P.Advance(4.0);
	P.Heal(4.0, 50.0);
	EXPECT(P.IsDefeated());
}

TEST(DefeatHappensOnceAndEndsInput)
{
	FPlayerCombat P;
	for (int I = 1; I <= 8; ++I) { P.AddAttack(Overhead(I, I * 1.0)); }
	const auto E = P.Advance(6.5);
	EXPECT(Of(E, EType::Defeated).size() == 1);
	EXPECT(Near(P.GetHealth(), 0.0));
	P.Tap(7.0);
	EXPECT(P.Advance(10.0).empty());
}

// The same presses must produce the same fight at any frame rate.
TEST(WholeFightIsFrameRateIndependent)
{
	const auto Play = [](int Fps)
	{
		FPlayerCombat P;
		for (int I = 1; I <= 5; ++I) { P.AddAttack(Overhead(I, I * 1.0)); }
		const struct { double Time; int What; } Inputs[] = {
			{0.30, 0}, {0.96, 1}, {1.01, 0}, {1.93, 2}, {2.04, 0}, {2.90, 0}, {3.60, 3}, {4.20, 0}, {4.40, 4}, {4.98, 1}, {5.10, 0}};
		std::vector<double> Trace;
		size_t Next = 0;
		for (int F = 1; F <= 7 * Fps; ++F)
		{
			const double Now = double(F) / Fps;
			for (; Next < std::size(Inputs) && Inputs[Next].Time <= Now; ++Next)
			{
				const double T = Inputs[Next].Time;
				switch (Inputs[Next].What)
				{
				case 0: P.Tap(T); break;
				case 1: P.Flick(EDir::Up, T, T); break;
				case 2: P.Flick(EDir::Left, T, T); break;
				case 3: P.BeginGuard(T, T); break;
				default: P.EndGuard(T); break;
				}
			}
			for (const auto& E : P.Advance(Now))
			{
				Trace.push_back(double(E.Type));
				Trace.push_back(E.Time);
				Trace.push_back(double(E.Strike.Kind));
			}
		}
		Trace.push_back(P.GetHealth());
		Trace.push_back(P.GetPosture().GetValue());
		return Trace;
	};
	const auto Reference = Play(240);
	EXPECT(Reference.size() > 30);
	for (const int Fps : {5, 30, 60, 120})
	{
		const auto Trace = Play(Fps);
		EXPECT(Trace.size() == Reference.size());
		for (size_t I = 0; I < std::min(Trace.size(), Reference.size()); ++I) { EXPECT(Near(Trace[I], Reference[I], 1e-6)); }
	}
}

static std::vector<FCombatEvent> DrawAt(FPlayerCombat& P, EStrokeShape Shape, double Onset, double Done, double Until)
{
	P.Draw(Shape, EDir::None, EDir::None, Onset, Done);
	return P.Advance(Until);
}

TEST(EachShapeIsADifferentTechnique)
{
	const auto Contact = [](EStrokeShape Shape) { FPlayerCombat P; return Of(DrawAt(P, Shape, 0.8, 1.0, 3.0), EType::StrikeLanded); };
	EXPECT(Contact(EStrokeShape::Zigzag).size() == 3 && Contact(EStrokeShape::Vee).size() == 1);
	EXPECT(Contact(EStrokeShape::Vee)[0].Time > Contact(EStrokeShape::Circle)[0].Time);
	EXPECT(Contact(EStrokeShape::None).empty());
	EXPECT(ComputeStrikeEffect(EStrikeKind::Attack, EEnemyStance::Guarding, EStrokeShape::Vee).EnemyPosture > 2.0 * ComputeStrikeEffect(EStrikeKind::Attack, EEnemyStance::Guarding, EStrokeShape::Zigzag).EnemyPosture);
}

TEST(AStrokeBegunInAnOpeningKeepsIt)
{
	const auto Kind = [](double Onset, double Done)
	{
		FPlayerCombat P;
		P.AddAttack(Overhead(1, 1.0));
		P.Flick(EDir::Up, 1.0, 1.0);
		return Of(DrawAt(P, EStrokeShape::Vee, Onset, Done, 4.0), EType::StrikeStarted)[0].Strike.Kind;
	};
	EXPECT(Kind(1.5, 1.95) == EStrikeKind::Counter);
	EXPECT(Kind(1.7, 1.95) == EStrikeKind::Attack);
	EXPECT(Kind(1.5, 3.5) == EStrikeKind::Attack); // no keeping it alive with an endless scribble
}

TEST(AWhirlTurnsBladesAsideButNotTwiceInARow)
{
	FPlayerCombat P;
	P.AddAttack(Overhead(1, 1.2));
	P.AddAttack(Overhead(2, 2.2));
	P.Draw(EStrokeShape::Circle, EDir::None, EDir::None, 0.7, 1.0);
	P.Advance(1.9);
	P.Draw(EStrokeShape::Circle, EDir::None, EDir::None, 1.8, 2.0);
	FPlayerCombat Q;
	Q.AddAttack(Overhead(1, 1.2));
	const auto First = Of(DrawAt(Q, EStrokeShape::Circle, 0.7, 1.0, 1.9), EType::Defended);
	const auto Second = Of(P.Advance(3.0), EType::Defended);
	EXPECT(First.size() == 1 && First[0].Defense.Result == EDefenseResult::GoodDeflect);
	EXPECT(Second.size() == 1 && Second[0].Defense.Result == EDefenseResult::Hit);
}

TEST(ALeapPassesOverLowAttacksOnly)
{
	const auto Result = [](EDir Evade)
	{
		FPlayerCombat P;
		FIncomingAttack A = Overhead(1, 1.2);
		A.EvadeDirections = DirectionBit(Evade);
		P.AddAttack(A);
		return Of(DrawAt(P, EStrokeShape::Caret, 0.7, 1.0, 2.0), EType::Defended)[0].Defense.Result;
	};
	EXPECT(Result(EDir::Up) == EDefenseResult::Evaded && Result(EDir::Down) == EDefenseResult::Hit);
}

TEST(ASealIsBrokenOnlyByItsShape)
{
	const auto Try = [](std::vector<EStrokeShape> Shapes)
	{
		FPlayerCombat P;
		FIncomingAttack A = Overhead(1, 3.0);
		A.Sigil = EStrokeShape::Vee;
		A.bGuardable = false;
		P.AddAttack(A);
		P.BeginGuard(0.5, 0.5);
		double T = 1.5;
		for (const EStrokeShape Shape : Shapes) { P.Draw(Shape, EDir::Up, EDir::None, T, T + 0.3); T += 0.5; }
		return Of(P.Advance(4.0), EType::Defended)[0].Defense.Result;
	};
	EXPECT(Try({EStrokeShape::Vee}) == EDefenseResult::PerfectDeflect);
	EXPECT(Try({EStrokeShape::Line, EStrokeShape::Circle, EStrokeShape::Vee}) == EDefenseResult::PerfectDeflect); // may try again
	EXPECT(Try({EStrokeShape::Line, EStrokeShape::Circle}) == EDefenseResult::Hit);
	EXPECT(Try({}) == EDefenseResult::Hit);

	FPlayerCombat P; // and the player is told which mistake it was
	FIncomingAttack A = Overhead(1, 3.0);
	A.Sigil = EStrokeShape::Vee;
	P.AddAttack(A);
	EXPECT(P.Draw(EStrokeShape::Circle, EDir::None, EDir::None, 1.5, 1.8).Verdict == EAttemptVerdict::WrongShape);
	EXPECT(P.Draw(EStrokeShape::Vee, EDir::None, EDir::None, 2.0, 2.3).Verdict == EAttemptVerdict::Accepted);
}

TEST(ADiagonalAttackAcceptsEitherOfItsDirections)
{
	for (const EDir Direction : {EDir::Up, EDir::Down, EDir::Right})
	{
		FPlayerCombat P;
		FIncomingAttack A = Overhead(1, 1.0);
		A.Answer = EDir::Right;
		A.AlsoDeflects = DirectionBit(EDir::Up);
		A.EvadeDirections = 0;
		P.AddAttack(A);
		P.Flick(Direction, 1.0, 1.0);
		const bool bDeflected = Of(P.Advance(2.0), EType::Defended)[0].Defense.Result == EDefenseResult::PerfectDeflect;
		EXPECT(bDeflected == (Direction != EDir::Down));
	}
}

TEST(ADiagonalLineTakesTheDirectionThatWorks)
{
	const auto Result = [](EDir Main, EDir Other)
	{
		FPlayerCombat P;
		P.AddAttack(Overhead(1, 1.0));
		P.Flick(Main, 1.0, 1.0, Other);
		return Of(P.Advance(2.0), EType::Defended)[0].Defense.Result;
	};
	EXPECT(Result(EDir::Down, EDir::Up) == EDefenseResult::PerfectDeflect);
	EXPECT(Result(EDir::Down, EDir::None) == EDefenseResult::Hit);
}

// Random fights with crowded blows and inputs, where one slow frame can cover several events.
TEST(RandomFightsAreFrameRateIndependent)
{
	const auto Play = [](unsigned Seed, int Fps)
	{
		const auto Random = [&Seed](int Limit) { Seed = Seed * 1664525u + 1013904223u; return int((Seed >> 16) % unsigned(Limit)); };
		FPlayerCombatConfig Config;
		Config.MaxHealth = 400.0;
		FPlayerCombat P(Config);
		double Contact = 0.5;
		for (int I = 0; I < 14; ++I)
		{
			FIncomingAttack A;
			A.Id = I;
			A.ContactTime = Contact;
			A.Answer = EDir(1 + Random(4));
			A.EvadeDirections = DirectionBit(EDir(1 + Random(4)));
			A.bGuardable = Random(5) != 0;
			A.PostureDamage = 10.0 + Random(50);
			P.AddAttack(A);
			Contact += 0.0613 + Random(700) / 1000.0;
		}
		std::vector<double> Trace;
		double InputTime = 0.0317 + Random(200) / 1000.0;
		for (int F = 1; F <= 12 * Fps; ++F)
		{
			const double Now = double(F) / Fps;
			for (; InputTime <= Now; InputTime += 0.0217 + Random(400) / 1000.0)
			{
				switch (Random(5))
				{
				case 0: P.Tap(InputTime); break;
				case 1: P.BeginGuard(InputTime, InputTime); break;
				case 2: P.EndGuard(InputTime); break;
				default: P.Flick(EDir(1 + Random(4)), InputTime, InputTime); break;
				}
			}
			for (const auto& E : P.Advance(Now))
			{
				Trace.insert(Trace.end(), {double(E.Type), E.Time, double(E.Defense.Result), double(E.Defense.Reason), double(E.Strike.Kind)});
			}
		}
		Trace.push_back(P.GetHealth());
		Trace.push_back(P.GetPosture().GetValue());
		return Trace;
	};
	int Different = 0;
	for (unsigned Seed = 1; Seed <= 400; ++Seed)
	{
		const auto Reference = Play(Seed, 240);
		for (const int Fps : {1, 7, 30, 60})
		{
			const auto Trace = Play(Seed, Fps);
			Different += !std::equal(Trace.begin(), Trace.end(), Reference.begin(), Reference.end(),
				[](double A, double B) { return Near(A, B, 1e-5); });
		}
	}
	if (Different) { std::printf("    %d of 1600 replays differed\n", Different); }
	EXPECT(Different == 0);
}

RUN_ALL_TESTS()
