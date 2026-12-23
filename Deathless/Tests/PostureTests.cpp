#include "Logic/Posture.h"
#include "TestSupport.h"

using namespace Deathless;

// Defaults: max 100, recovery starts after 1 s at 12 per second, a break lasts 2 s.

TEST(PressureAddsUpAndBreaksAtTheLimit)
{
	FPosture P;
	EXPECT(!P.Add(0.0, 60.0));
	EXPECT(Near(P.GetValue(), 60.0));
	EXPECT(!P.IsBroken());
	EXPECT(P.Add(0.1, 40.0));
	EXPECT(P.IsBroken());
}

TEST(RecoveryWaitsForTheDelay)
{
	FPosture P;
	P.Add(0.0, 50.0);
	P.Advance(1.0);
	EXPECT(Near(P.GetValue(), 50.0));
	P.Advance(2.0);
	EXPECT(Near(P.GetValue(), 38.0));
	P.Advance(60.0);
	EXPECT(Near(P.GetValue(), 0.0));
}

TEST(NewPressureRestartsTheDelay)
{
	FPosture P;
	P.Add(0.0, 50.0);
	P.Add(0.9, 10.0);
	P.Advance(1.9);
	EXPECT(Near(P.GetValue(), 60.0));
}

TEST(BreakEndsWithACleanSlate)
{
	FPosture P;
	P.Add(0.0, 100.0);
	P.Advance(1.99);
	EXPECT(P.IsBroken());
	EXPECT(!P.Add(1.99, 50.0)); // already broken: nothing more to break
	P.Advance(2.0);
	EXPECT(!P.IsBroken());
	EXPECT(Near(P.GetValue(), 0.0));
}

TEST(PressureAfterAMissedFrameStillLandsAfterTheBreakEnds)
{
	FPosture P;
	P.Add(0.0, 100.0);
	P.Add(2.5, 30.0); // no Advance in between
	EXPECT(!P.IsBroken());
	EXPECT(Near(P.GetValue(), 30.0));
}

TEST(NonBreakingPressureStopsShortOfTheLimit)
{
	FPosture P;
	P.Add(0.0, 90.0);
	EXPECT(!P.Add(0.1, 50.0, false));
	EXPECT(!P.IsBroken());
	EXPECT(P.GetValue() >= 90.0 && P.GetValue() < 100.0);
}

TEST(RecoveryScaleOnlyAffectsTimeAfterItChanges)
{
	FPosture P;
	P.Add(0.0, 50.0);
	P.SetRecoveryScale(2.0, 0.5);
	P.Advance(3.0);
	EXPECT(Near(P.GetValue(), 50.0 - 12.0 - 6.0));
}

TEST(LowHealthSlowsRecoveryAndGuardingSpeedsIt)
{
	EXPECT(Near(PostureRecoveryScale(1.0, false), 1.0));
	EXPECT(PostureRecoveryScale(0.2, false) < PostureRecoveryScale(0.8, false));
	EXPECT(PostureRecoveryScale(0.0, false) > 0.0);
	EXPECT(PostureRecoveryScale(0.5, true) > PostureRecoveryScale(0.5, false));
}

TEST(PostureIsFrameRateIndependent)
{
	for (const int Fps : {30, 60, 120, 240})
	{
		FPosture P;
		P.Add(0.0, 80.0);
		for (int I = 1; I <= 4 * Fps; ++I) { P.Advance(double(I) / Fps); }
		EXPECT(Near(P.GetValue(), 80.0 - 36.0));
	}
}

RUN_ALL_TESTS()
