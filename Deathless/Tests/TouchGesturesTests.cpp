#include "Logic/TouchGestures.h"
#include "TestSupport.h"

using namespace Deathless;

using EKind = EGestureKind;
constexpr bool GuardSide = true;
constexpr bool ActionSide = false;

static bool Only(const std::vector<FGestureEvent>& Events, EKind Kind) { return Events.size() == 1 && Events[0].Kind == Kind; }

TEST(GuardSideGuardsTheInstantItIsTouched)
{
	FTouchGestures T;
	const auto E = T.Press(0, 1.0, 0.2, 0.5, GuardSide);
	EXPECT(Only(E, EKind::HoldBegin));
	EXPECT(!E.empty() && E[0].OnsetTime == 1.0 && E[0].RecognizedTime == 1.0);
	EXPECT(Only(T.Release(0, 1.05), EKind::HoldEnd));
}

TEST(ActionSideTapsAndFlicks)
{
	FTouchGestures T;
	EXPECT(T.Press(0, 0.0, 1.5, 0.5, ActionSide).empty());
	EXPECT(Only(T.Release(0, 0.08), EKind::Tap));
	T.Press(0, 1.0, 1.5, 0.5, ActionSide);
	const auto E = T.Move(0, 1.03, 1.5, 0.62);
	EXPECT(Only(E, EKind::Swipe));
	EXPECT(!E.empty() && E[0].Direction == ESwipeDirection::Up);
}

TEST(OneThumbGuardsWhileTheOtherDeflects)
{
	FTouchGestures T;
	T.Press(0, 0.0, 0.2, 0.5, GuardSide);
	T.Press(1, 0.5, 1.5, 0.5, ActionSide);
	EXPECT(Only(T.Move(1, 0.53, 1.6, 0.5), EKind::Swipe));
	EXPECT(T.Release(1, 0.60).empty()); // guard is still held by the first thumb
	EXPECT(Only(T.Release(0, 0.90), EKind::HoldEnd));
}

TEST(TwoHoldingFingersAreOneGuard)
{
	FTouchGestures T;
	EXPECT(T.Press(0, 0.0, 0.2, 0.5, GuardSide).size() == 1);
	EXPECT(T.Press(1, 0.1, 0.3, 0.5, GuardSide).empty());
	EXPECT(T.Release(0, 0.2).empty());
	EXPECT(Only(T.Release(1, 0.3), EKind::HoldEnd));
}

TEST(HoldingTheActionSideAlsoGuards)
{
	FTouchGestures T;
	T.Press(0, 0.0, 1.5, 0.5, ActionSide);
	EXPECT(T.Tick(0.1).empty());
	EXPECT(Only(T.Tick(0.2), EKind::HoldBegin));
	EXPECT(Only(T.Release(0, 0.5), EKind::HoldEnd));
}

// A call or notification can take the screen away without sending any release.
TEST(LosingTheScreenDropsTheGuardAndForgetsFingers)
{
	FTouchGestures T;
	T.Press(0, 0.0, 0.2, 0.5, GuardSide);
	T.Press(1, 0.1, 1.5, 0.5, ActionSide);
	EXPECT(Only(T.CancelAll(0.2), EKind::HoldEnd));
	EXPECT(T.Release(0, 0.3).empty());
	EXPECT(T.Release(1, 0.3).empty());
	EXPECT(T.CancelAll(0.4).empty());
	EXPECT(T.Press(0, 1.0, 0.2, 0.5, GuardSide).size() == 1);
}

TEST(UnknownFingersAreIgnored)
{
	FTouchGestures T;
	EXPECT(T.Press(-1, 0.0, 0, 0, GuardSide).empty());
	EXPECT(T.Press(99, 0.0, 0, 0, GuardSide).empty());
	EXPECT(T.Move(99, 0.1, 1, 1).empty());
	EXPECT(T.Release(99, 0.1).empty());
}

RUN_ALL_TESTS()
