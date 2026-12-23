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
	FAttemptFeedback Press(double Time, EDir Direction = EDir::Up) { return R.Respond(Direction, Time, Time); }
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
	EXPECT(R.Respond(EDir::Up, 1.0, 1.0).Verdict == EVerdict::NoAttack);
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
		R.Respond(EDir::Up, 1.0, 1.0);
		const auto O = R.Advance(2.0);
		EXPECT(O.size() == 1 && O[0].Result == EDefenseResult::PerfectDeflect);
	}
}

TEST(SwipeIsJudgedOnWhenTheHandMoved)
{
	FOneOverhead S;
	EXPECT(S.R.Respond(EDir::Up, 0.99, 1.06).Verdict == EVerdict::Accepted);
	const auto O = S.Finish();
	EXPECT(O.Result == EDefenseResult::PerfectDeflect);
	EXPECT(Near(O.Time, 1.06));
}

TEST(FastTwoHitComboNeedsTwoAnswers)
{
	FDefenseResolver R;
	R.AddAttack(Attack(1, 1.0, EDir::Left));
	R.AddAttack(Attack(2, 1.2, EDir::Right));
	EXPECT(R.Respond(EDir::Left, 0.98, 0.98).AttackId == 1);
	EXPECT(R.Respond(EDir::Right, 1.19, 1.19).AttackId == 2);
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
		EXPECT(R.Respond(EDir::Up, 0.99, 0.99).Verdict == EVerdict::WrongDirection);
		EXPECT(R.Respond(EDir::Right, 1.19, 1.19).Verdict == EVerdict::Accepted);
	}
	{
		FDefenseResolver R; // late, then on time
		R.AddAttack(Attack(1, 1.0));
		R.AddAttack(Attack(2, 1.3));
		EXPECT(R.Respond(EDir::Up, 1.09, 1.09).Verdict == EVerdict::TooLate);
		EXPECT(R.Respond(EDir::Up, 1.29, 1.29).Verdict == EVerdict::Accepted);
	}
}

TEST(OutcomesComeBackInTimeOrder)
{
	FDefenseResolver R;
	R.AddAttack(Attack(2, 1.05)); // added out of order too
	R.AddAttack(Attack(1, 1.0));
	R.Respond(EDir::Left, 1.03, 1.03);  // dooms attack 1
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
	EXPECT(R.Respond(EDir::Up, 1.10, 1.10).Verdict == EVerdict::Accepted);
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
				case 0: R.Respond(EDir::Up, T, T); break;
				case 1: R.Respond(EDir::Left, T, T); break;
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

// Evades. An overhead is deflected upwards and side-stepped left or right.
static FIncomingAttack Overhead(int Id, double Contact)
{
	FIncomingAttack A = Attack(Id, Contact, EDir::Up);
	A.EvadeDirections = DirectionBit(EDir::Left) | DirectionBit(EDir::Right);
	return A;
}

static FDefenseOutcome AnswerOverhead(EDir Direction, double Time)
{
	FDefenseResolver R;
	R.AddAttack(Overhead(1, 1.0));
	R.Respond(Direction, Time, Time);
	const auto O = R.Advance(5.0);
	EXPECT(O.size() == 1);
	return O.empty() ? FDefenseOutcome{} : O[0];
}

TEST(SideStepAvoidsAnOverhead)
{
	EXPECT(AnswerOverhead(EDir::Left, 0.95).Result == EDefenseResult::PerfectEvade);
	EXPECT(AnswerOverhead(EDir::Right, 0.82).Result == EDefenseResult::Evaded);
	EXPECT(Near(AnswerOverhead(EDir::Left, 0.95).Time, 1.0));
	EXPECT(AnswerOverhead(EDir::Up, 0.95).Result == EDefenseResult::PerfectDeflect);
	EXPECT(AnswerOverhead(EDir::Down, 0.95).Reason == EHitReason::WrongDirection);
}

TEST(SteppingAwayAfterTheBladeLandsIsTooLate)
{
	const auto O = AnswerOverhead(EDir::Left, 1.02);
	EXPECT(O.Result == EDefenseResult::Hit);
	EXPECT(O.Reason == EHitReason::TooLate);
}

TEST(SteppingAwayFarTooEarlyGetsCaught)
{
	EXPECT(AnswerOverhead(EDir::Left, 0.75).Reason == EHitReason::TooEarly);
	FDefenseResolver R; // and a second try cannot rescue it
	R.AddAttack(Overhead(1, 1.0));
	R.Respond(EDir::Left, 0.65, 0.65);
	R.Respond(EDir::Left, 0.95, 0.95);
	const auto O = R.Advance(5.0);
	EXPECT(O.size() == 1 && O[0].Result == EDefenseResult::Hit);
}

TEST(EvadeAvoidsWhatGuardCannotStop)
{
	FIncomingAttack Thrust = Overhead(1, 1.0);
	Thrust.bGuardable = false;
	FDefenseResolver R;
	R.AddAttack(Thrust);
	R.Respond(EDir::Right, 0.95, 0.95);
	const auto O = R.Advance(5.0);
	EXPECT(O.size() == 1 && O[0].Result == EDefenseResult::PerfectEvade);
}

TEST(EvadingLeavesYouOpenToAFastFollowUp)
{
	const auto SecondHit = [](double SecondContact, EDir First)
	{
		FDefenseResolver R;
		R.AddAttack(Overhead(1, 1.0));
		R.AddAttack(Overhead(2, SecondContact));
		R.Respond(First, 0.95, 0.95);
		R.Respond(EDir::Up, SecondContact - 0.02, SecondContact - 0.02);
		return R.Advance(5.0).back();
	};
	const auto Caught = SecondHit(1.25, EDir::Left);
	EXPECT(Caught.Reason == EHitReason::Busy && Caught.Busy == EBusyReason::Evading);
	EXPECT(SecondHit(1.25, EDir::Up).Result == EDefenseResult::PerfectDeflect); // deflecting keeps you ready
	EXPECT(SecondHit(1.30, EDir::Left).Result == EDefenseResult::PerfectDeflect);
}

TEST(BusySwordCannotDefendUntilItIsFree)
{
	const auto Defend = [](double Contact, bool bGuard)
	{
		FDefenseResolver R;
		R.AddAttack(Attack(1, Contact));
		if (bGuard) { R.BeginGuard(0.1, 0.1); }
		R.SetBusy(0.6, 1.0, EBusyReason::Attacking);
		FAttemptFeedback F;
		if (!bGuard) { F = R.Respond(EDir::Up, Contact - 0.05, Contact - 0.05); }
		auto O = R.Advance(5.0);
		EXPECT(O.size() == 1);
		if (!O.empty() && O[0].Result == EDefenseResult::Hit && !bGuard) { EXPECT(F.Verdict == EVerdict::Busy && F.Busy == EBusyReason::Attacking); }
		return O.empty() ? FDefenseOutcome{} : O[0];
	};
	EXPECT(Defend(0.95, false).Reason == EHitReason::Busy);
	EXPECT(Near(Defend(0.95, false).Time, 0.95)); // no late window to wait for
	EXPECT(Defend(0.95, true).Reason == EHitReason::Busy);
	// Pressed while still busy, but the sword is back by contact.
	EXPECT(Defend(1.02, false).Result == EDefenseResult::PerfectDeflect);
	EXPECT(Defend(1.02, true).Result == EDefenseResult::Guarded);
}

TEST(KnowsWhenAnAnswerWillPlayOut)
{
	FOneOverhead S;
	EXPECT(!S.R.GetAnswerTime());
	EXPECT(!S.R.HasThreat(0.5) && S.R.HasThreat(0.7));
	S.Press(0.95);
	EXPECT(S.R.GetAnswerTime() && Near(*S.R.GetAnswerTime(), 1.0));
	S.R.Advance(1.0);
	EXPECT(!S.R.GetAnswerTime());
}

RUN_ALL_TESTS()
