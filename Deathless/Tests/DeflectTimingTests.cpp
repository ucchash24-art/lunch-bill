#include "Logic/DeflectTiming.h"
#include "TestSupport.h"

using namespace Deathless;

static const FTimingWindows Windows; // early 75/160 ms, late 50/75 ms
static ETimingGrade At(double Milliseconds) { return JudgeTiming(10.0, 10.0 + Milliseconds / 1000.0, Windows).Grade; }

TEST(PerfectWindowIncludesItsEdges)
{
	EXPECT(At(0) == ETimingGrade::Perfect);
	EXPECT(At(-75) == ETimingGrade::Perfect);
	EXPECT(At(50) == ETimingGrade::Perfect);
}

TEST(GoodWindowSurroundsPerfect)
{
	EXPECT(At(-76) == ETimingGrade::Good);
	EXPECT(At(-160) == ETimingGrade::Good);
	EXPECT(At(51) == ETimingGrade::Good);
	EXPECT(At(75) == ETimingGrade::Good);
}

TEST(OutsideSaysWhichWayItMissed)
{
	EXPECT(At(-161) == ETimingGrade::TooEarly);
	EXPECT(At(76) == ETimingGrade::TooLate);
}

TEST(ErrorIsSignedSecondsFromContact)
{
	EXPECT(Near(JudgeTiming(10.0, 9.9, Windows).Error, -0.1));
	EXPECT(Near(JudgeTiming(10.0, 10.02, Windows).Error, 0.02));
}

TEST(WindowsScaleForDifficultyAndAccessibility)
{
	const FTimingWindows Wide = Windows.Scaled(2.0);
	EXPECT(JudgeTiming(10.0, 9.70, Wide).Grade == ETimingGrade::Good);
	EXPECT(JudgeTiming(10.0, 9.86, Wide).Grade == ETimingGrade::Perfect);
}

RUN_ALL_TESTS()
