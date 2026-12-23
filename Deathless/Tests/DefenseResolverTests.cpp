#include "Logic/DefenseResolver.h"
#include "TestSupport.h"

#include <algorithm>

using namespace Deathless;

using EDir = ESwipeDirection;
using EVerdict = EAttemptVerdict;

static FIncomingAttack Attack(int Id, double Contact, EDir Answer = EDir::Up)
{
	FIncomingAttack A;
	A.Id = Id;
	A.ContactTime = Contact;
	A.Answer = Answer;
	return A;
}

// Runs a resolver holding one overhead that lands at t = 1.
struct FOneOverhead
{
	FDefenseResolver R;
	FOneOverhead() { R.AddAttack(Attack(1, 1.0)); }
	FAttemptFeedback Press(double Time, EDir Direction = EDir::Up) { return R.Deflect(Direction, Time, Time); }
	FDefenseOutcome Finish()
	{
		const auto Outcomes = R.Advance(5.0);
		EXPECT(Outcomes.size() == 1);
		return Outcomes.empty() ? FDefenseOutcome{} : Outcomes[0];
	}
};

TEST(EarlyDeflectLandsAtTheMomentOfContact)
{
	FOneOverhead S;
	EXPECT(S.Press(0.95).Verdict == EVerdict::Accepted);
	EXPECT(S.R.Advance(0.99).empty());
	const auto O = S.Finish();
	EXPECT(O.Result == EDefenseResult::PerfectDeflect);
	EXPECT(Near(O.Time, 1.0));
	EXPECT(Near(O.TimingError, -0.05));
}

TEST(LateDeflectLandsWhenItIsPressed)
{
	FOneOverhead S;
	EXPECT(S.R.Advance(1.02).empty()); // the hit waits for the late window
	EXPECT(S.Press(1.06).Verdict == EVerdict::Accepted);
	const auto O = S.Finish();
	EXPECT(O.Result == EDefenseResult::GoodDeflect);
	EXPECT(Near(O.Time, 1.06));
}

TEST(NoAnswerIsAHitOnceTheLateWindowCloses)
{
	FOneOverhead S;
	EXPECT(S.R.Advance(1.075).empty());
	const auto O = S.Finish();
	EXPECT(O.Result == EDefenseResult::Hit);
	EXPECT(O.Reason == EHitReason::NoAnswer);
	EXPECT(Near(O.Time, 1.075));
	EXPECT(S.R.Advance(9.0).empty()); // reported once
}

TEST(WrongDirectionIsAHitAndCannotBeCorrected)
{
	FOneOverhead S;
	EXPECT(S.Press(0.85, EDir::Left).Verdict == EVerdict::WrongDirection);
	S.Press(1.0, EDir::Up);
	const auto O = S.Finish();
	EXPECT(O.Result == EDefenseResult::Hit);
	EXPECT(O.Reason == EHitReason::WrongDirection);
	EXPECT(Near(O.Time, 1.0));
}

TEST(WrongDirectionAlsoDropsTheGuard)
{
	FOneOverhead S;
	S.R.BeginGuard(0.5, 0.5);
	S.Press(0.95, EDir::Left);
	EXPECT(S.Finish().Reason == EHitReason::WrongDirection);
}

TEST(PressingFarTooEarlySaysSoAndExplainsTheHit)
{
	FOneOverhead S;
	const auto F = S.Press(0.80);
	EXPECT(F.Verdict == EVerdict::TooEarly);
	EXPECT(F.AttackId == 1);
	EXPECT(Near(F.TimingError, -0.20));
	EXPECT(S.Finish().Reason == EHitReason::TooEarly);
}

TEST(AnEarlyMistakeCanBeSavedButNotPerfectly)
{
	FOneOverhead S;
	S.Press(0.70);
	EXPECT(S.Press(0.96).Verdict == EVerdict::Accepted);
	EXPECT(S.Finish().Result == EDefenseResult::GoodDeflect);
}

TEST(MashingEveryDirectionDoesNotWork)
{
	FOneOverhead S;
	const EDir Keys[] = {EDir::Left, EDir::Right, EDir::Down, EDir::Up};
	for (int I = 0; I < 40; ++I) { S.Press(0.5 + I * 0.02, Keys[I % 4]); }
	EXPECT(S.Finish().Result == EDefenseResult::Hit);
}

// Steady pressing at every rhythm and starting offset, even in the right direction.
TEST(SteadyPressingIsNeverRewarded)
{
	for (int Interval = 50; Interval <= 350; Interval += 10)
	{
		int Perfect = 0, Deflected = 0;
		for (int Phase = 0; Phase < Interval; ++Phase)
		{
			FOneOverhead S;
			for (int T = Phase; T < 1200; T += Interval) { S.Press(T / 1000.0); }
			const auto Result = S.Finish().Result;
			Perfect += Result == EDefenseResult::PerfectDeflect;
			Deflected += Result != EDefenseResult::Hit;
		}
		if (Interval < 240) { EXPECT(Deflected == 0); } // fast mashing always gets hit
		if (Interval <= 320) { EXPECT(Perfect == 0); }  // slow mashing never earns the counter
	}
}

TEST(ActingWellBeforeAnAttackCostsNothing)
{
	FOneOverhead S;
	EXPECT(S.Press(0.55, EDir::Left).Verdict == EVerdict::NoAttack); // an evade or attack
	EXPECT(S.Press(0.98).Verdict == EVerdict::Accepted);
	EXPECT(S.Finish().Result == EDefenseResult::PerfectDeflect);
}

TEST(PressingJustAfterBeingHitReportsHowLate)
{
	FOneOverhead S;
	EXPECT(S.R.Advance(1.08).size() == 1);
	const auto F = S.Press(1.12);
	EXPECT(F.Verdict == EVerdict::TooLate);
	EXPECT(F.AttackId == 1);
	EXPECT(Near(F.TimingError, 0.12));
}

TEST(PressingWithNothingIncomingIsNotAMistake)
{
	FDefenseResolver R;
	EXPECT(R.Deflect(EDir::Up, 1.0, 1.0).Verdict == EVerdict::NoAttack);
	FOneOverhead S;
	EXPECT(S.Press(0.2).Verdict == EVerdict::NoAttack);
	EXPECT(S.Finish().Reason == EHitReason::NoAnswer);
}

TEST(GuardBlocksAtContactWithoutWaiting)
{
	FOneOverhead S;
	S.R.BeginGuard(0.5, 0.5);
	const auto Outcomes = S.R.Advance(1.0);
	EXPECT(Outcomes.size() == 1 && Outcomes[0].Result == EDefenseResult::Guarded);
}

TEST(GuardRaisedAfterContactIsTooLate)
{
	FOneOverhead S;
	S.R.BeginGuard(1.01, 1.01);
	EXPECT(S.Finish().Result == EDefenseResult::Hit);
}

TEST(GuardDroppedBeforeContactDoesNotBlock)
{
	FOneOverhead S;
	S.R.BeginGuard(0.5, 0.5);
	S.R.EndGuard(0.99);
	EXPECT(S.Finish().Result == EDefenseResult::Hit);
}

TEST(GuardIsJudgedFromWhenTheHoldBegan)
{
	FOneOverhead S; // a held click is only known to be a hold 180 ms later
	S.R.BeginGuard(0.85, 1.03);
	const auto O = S.Finish();
	EXPECT(O.Result == EDefenseResult::Guarded);
	EXPECT(Near(O.Time, 1.03));
}

TEST(UnguardableAttackGoesThroughGuardButCanBeDeflected)
{
	FIncomingAttack A = Attack(1, 1.0);
	A.bGuardable = false;
	{
		FDefenseResolver R;
		R.AddAttack(A);
		R.BeginGuard(0.5, 0.5);
		const auto O = R.Advance(2.0);
		EXPECT(O.size() == 1 && O[0].Result == EDefenseResult::Hit && O[0].Reason == EHitReason::Unguardable);
	}
	{
		FDefenseResolver R;
		R.AddAttack(A);
		R.BeginGuard(0.5, 0.5);
		R.Deflect(EDir::Up, 1.0, 1.0);
		const auto O = R.Advance(2.0);
		EXPECT(O.size() == 1 && O[0].Result == EDefenseResult::PerfectDeflect);
	}
}

TEST(SwipeIsJudgedOnWhenTheHandMoved)
{
	FOneOverhead S;
	EXPECT(S.R.Deflect(EDir::Up, 0.99, 1.06).Verdict == EVerdict::Accepted);
	const auto O = S.Finish();
	EXPECT(O.Result == EDefenseResult::PerfectDeflect);
	EXPECT(Near(O.Time, 1.06));
}

TEST(FastTwoHitComboNeedsTwoAnswers)
{
	FDefenseResolver R;
	R.AddAttack(Attack(1, 1.0, EDir::Left));
	R.AddAttack(Attack(2, 1.2, EDir::Right));
	EXPECT(R.Deflect(EDir::Left, 0.98, 0.98).AttackId == 1);
	EXPECT(R.Deflect(EDir::Right, 1.19, 1.19).AttackId == 2);
	const auto O = R.Advance(2.0);
	EXPECT(O.size() == 2);
	EXPECT(std::all_of(O.begin(), O.end(), [](const auto& X) { return X.Result == EDefenseResult::PerfectDeflect; }));
}

TEST(AMistakeOnOneHitDoesNotCostTheNext)
{
	{
		FDefenseResolver R; // wrong direction, then right
		R.AddAttack(Attack(1, 1.0, EDir::Left));
		R.AddAttack(Attack(2, 1.2, EDir::Right));
		EXPECT(R.Deflect(EDir::Up, 0.99, 0.99).Verdict == EVerdict::WrongDirection);
		EXPECT(R.Deflect(EDir::Right, 1.19, 1.19).Verdict == EVerdict::Accepted);
	}
	{
		FDefenseResolver R; // late, then on time
		R.AddAttack(Attack(1, 1.0));
		R.AddAttack(Attack(2, 1.3));
		EXPECT(R.Deflect(EDir::Up, 1.09, 1.09).Verdict == EVerdict::TooLate);
		EXPECT(R.Deflect(EDir::Up, 1.29, 1.29).Verdict == EVerdict::Accepted);
	}
}

TEST(OutcomesComeBackInTimeOrder)
{
	FDefenseResolver R;
	R.AddAttack(Attack(2, 1.05)); // added out of order too
	R.AddAttack(Attack(1, 1.0));
	R.Deflect(EDir::Left, 1.03, 1.03);  // dooms attack 1
	const auto O = R.Advance(2.0);
	EXPECT(O.size() == 2);
	EXPECT(O.size() == 2 && O[0].Time <= O[1].Time && O[0].Attack.Id == 1);
}

TEST(InterruptedAttackNeverLands)
{
	FOneOverhead S;
	EXPECT(S.R.CancelAttack(1));
	EXPECT(!S.R.CancelAttack(1));
	EXPECT(S.R.Advance(5.0).empty());
}

TEST(LatencyOffsetShiftsJudgementAndTheDeadline)
{
	FDefenseConfig Config;
	Config.InputLatency = 0.05;
	FDefenseResolver R(Config);
	R.AddAttack(Attack(1, 1.0));
	EXPECT(R.Advance(1.10).empty());
	EXPECT(R.Deflect(EDir::Up, 1.10, 1.10).Verdict == EVerdict::Accepted);
	const auto O = R.Advance(2.0);
	EXPECT(O.size() == 1 && Near(O[0].TimingError, 0.05) && O[0].Result == EDefenseResult::PerfectDeflect);
}

TEST(ReportsWhenAHitIsWaitingForALateAnswer)
{
	FOneOverhead S;
	EXPECT(!S.R.IsHitPending(0.99));
	EXPECT(S.R.IsHitPending(1.01)); // presentation covers this gap with contact hit-stop
	S.Press(1.02);
	EXPECT(!S.R.IsHitPending(1.03));
}

// The same timestamps must give the same fight however often the game updates.
TEST(OutcomesAreFrameRateIndependent)
{
	for (const int Fps : {5, 30, 60, 120, 240})
	{
		FDefenseResolver R;
		R.AddAttack(Attack(1, 1.0, EDir::Up));
		R.AddAttack(Attack(2, 1.4, EDir::Left));
		R.AddAttack(Attack(3, 1.8, EDir::Down));
		R.AddAttack(Attack(4, 2.2, EDir::Up));
		const struct { double Time; int What; } Inputs[] = {{0.97, 0}, {1.46, 1}, {1.70, 2}, {1.85, 3}};
		size_t Next = 0;
		std::vector<FDefenseOutcome> All;
		for (int I = 1; I <= 3 * Fps; ++I)
		{
			const double Now = double(I) / Fps;
			for (; Next < 4 && Inputs[Next].Time <= Now; ++Next)
			{
				const double T = Inputs[Next].Time;
				switch (Inputs[Next].What)
				{
				case 0: R.Deflect(EDir::Up, T, T); break;
				case 1: R.Deflect(EDir::Left, T, T); break;
				case 2: R.BeginGuard(T, T); break;
				default: R.EndGuard(T); break;
				}
			}
			for (const auto& O : R.Advance(Now)) { All.push_back(O); }
		}
		EXPECT(All.size() == 4);
		if (All.size() == 4)
		{
			EXPECT(All[0].Result == EDefenseResult::PerfectDeflect && Near(All[0].Time, 1.0));
			EXPECT(All[1].Result == EDefenseResult::GoodDeflect && Near(All[1].Time, 1.46));
			EXPECT(All[2].Result == EDefenseResult::Guarded && Near(All[2].Time, 1.8));
			EXPECT(All[3].Result == EDefenseResult::Hit && Near(All[3].Time, 2.275));
		}
	}
}

RUN_ALL_TESTS()
