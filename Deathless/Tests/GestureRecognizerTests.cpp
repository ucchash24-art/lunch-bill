#include "Logic/GestureRecognizer.h"

#include <cstdio>

using namespace Deathless;

static int Failures = 0;
#define EXPECT(Condition) \
	do { if (!(Condition)) { std::printf("FAIL %s:%d  %s\n", __FILE__, __LINE__, #Condition); ++Failures; } } while (0)

static void QuickPressIsATapStampedAtThePress()
{
	FPointerGestureRecognizer R;
	R.Press(1.0, 0, 0);
	EXPECT(!R.Tick(1.05));
	const auto E = R.Release(1.08);
	EXPECT(E && E->Kind == EGestureKind::Tap && E->OnsetTime == 1.0 && E->RecognizedTime == 1.08);
	EXPECT(!R.Release(1.09)); // duplicate release
}

static void SwipeFiresOnCrossingNotOnRelease()
{
	const struct { double X, Y; ESwipeDirection D; } Cases[] = {
		{0.1, 0.02, ESwipeDirection::Right}, {-0.1, 0.02, ESwipeDirection::Left},
		{0.02, 0.1, ESwipeDirection::Up},    {0.02, -0.1, ESwipeDirection::Down}};
	for (const auto& C : Cases)
	{
		FPointerGestureRecognizer R;
		R.Press(0, 0, 0);
		EXPECT(!R.Move(0.01, C.X * 0.3, C.Y * 0.3));
		const auto E = R.Move(0.03, C.X, C.Y);
		EXPECT(E && E->Kind == EGestureKind::Swipe && E->Direction == C.D);
		EXPECT(E && E->OnsetTime == 0.0 && E->RecognizedTime == 0.03);
		EXPECT(!R.Release(0.05)); // no extra tap
	}
}

static void OneLongDragIsOneSwipe()
{
	FPointerGestureRecognizer R;
	R.Press(0, 0, 0);
	int Swipes = 0;
	for (int I = 1; I <= 60; ++I)
	{
		const double T = I / 60.0;
		if (R.Move(T, I * 0.02, 0)) { ++Swipes; }
		EXPECT(!R.Tick(T)); // a swipe never becomes a hold
	}
	EXPECT(Swipes == 1);
}

static void SlowDriftIsNotASwipe()
{
	FPointerGestureRecognizer R;
	R.Press(0, 0, 0);
	for (int I = 1; I <= 120; ++I) { EXPECT(!R.Move(I / 60.0, I * 0.001, 0)); }
}

static void GuardThenSwipeWithoutReleasing()
{
	FPointerGestureRecognizer R;
	R.Press(0, 0, 0);
	EXPECT(!R.Tick(0.17));
	const auto Begin = R.Tick(0.19);
	EXPECT(Begin && Begin->Kind == EGestureKind::HoldBegin && Begin->OnsetTime == 0.0);
	EXPECT(!R.Tick(0.30));
	for (int I = 1; I <= 30; ++I) { R.Tick(0.30 + I / 60.0); }
	const auto Swipe = R.Move(0.82, -0.1, 0);
	EXPECT(Swipe && Swipe->Direction == ESwipeDirection::Left);
	EXPECT(Swipe && Swipe->OnsetTime > 0.79); // when the hand moved, not when it was resting
	const auto End = R.Release(0.90);
	EXPECT(End && End->Kind == EGestureKind::HoldEnd);
}

static void PausingRearmsTheNextSwipe()
{
	FPointerGestureRecognizer R;
	R.Press(0, 0, 0);
	EXPECT(R.Move(0.03, 0.1, 0).has_value());
	for (int I = 1; I <= 12; ++I) { R.Tick(0.03 + I / 60.0); }
	const auto Back = R.Move(0.26, 0, 0);
	EXPECT(Back && Back->Direction == ESwipeDirection::Left);
}

static void SlowFrameLongPressIsNotATap()
{
	FPointerGestureRecognizer R;
	R.Press(0, 0, 0);
	EXPECT(!R.Release(0.5));
}

// The same hand motion must give the same gesture at every frame rate.
static void SwipeIsFrameRateIndependent()
{
	for (const int Fps : {30, 60, 120, 240})
	{
		FPointerGestureRecognizer R;
		R.Press(0, 0, 0);
		int Swipes = 0;
		double At = -1;
		for (int I = 1; I <= Fps; ++I)
		{
			const double T = double(I) / Fps;
			const double Y = T < 0.1 ? T : 0.1; // 1.0 height/s for 100 ms, then still
			if (const auto E = R.Move(T, 0, Y)) { ++Swipes; At = E->RecognizedTime; EXPECT(E->Direction == ESwipeDirection::Up); }
			R.Tick(T);
		}
		EXPECT(Swipes == 1);
		EXPECT(At >= 0.06 - 1e-9 && At <= 0.06 + 1.0 / Fps + 1e-9);
	}
}

static void StickFlickFiresOnceAndIgnoresJitter()
{
	FStickFlickRecognizer R;
	EXPECT(!R.Update(0.00, 0.5, 0));
	const auto E = R.Update(0.01, 0.8, 0.1);
	EXPECT(E && E->Direction == ESwipeDirection::Right);
	EXPECT(!R.Update(0.02, 0.6, 0));
	EXPECT(!R.Update(0.03, 0.9, 0));
	EXPECT(!R.Update(0.04, 0.1, 0));
	EXPECT(R.Update(0.05, 0, -0.9).has_value());
}

int main()
{
	QuickPressIsATapStampedAtThePress();
	SwipeFiresOnCrossingNotOnRelease();
	OneLongDragIsOneSwipe();
	SlowDriftIsNotASwipe();
	GuardThenSwipeWithoutReleasing();
	PausingRearmsTheNextSwipe();
	SlowFrameLongPressIsNotATap();
	SwipeIsFrameRateIndependent();
	StickFlickFiresOnceAndIgnoresJitter();
	std::printf(Failures ? "%d check(s) failed\n" : "all gesture tests passed\n", Failures);
	return Failures ? 1 : 0;
}
