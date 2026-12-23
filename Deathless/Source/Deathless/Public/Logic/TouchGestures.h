#pragma once

// Engine-free. Turns several fingers into the same gestures as mouse and stick.
// The guard side of the screen guards on contact, with no wait to rule out a tap. The
// other side reads taps, flicks and holds. A flick works on either side.

#include "Logic/GestureRecognizer.h"

#include <array>
#include <vector>

namespace Deathless
{
	class FTouchGestures
	{
	public:
		using FEvents = std::vector<FGestureEvent>;

		static constexpr int MaxFingers = 10;

		explicit FTouchGestures(const FGestureConfig& InConfig = {}) : Config(InConfig) {}

		FEvents Press(int Finger, double Time, double X, double Y, bool bGuardSide)
		{
			FEvents Events;
			if (IsValid(Finger))
			{
				FGestureConfig FingerConfig = Config;
				if (bGuardSide)
				{
					FingerConfig.HoldSeconds = 0.0;
				}
				FPointerGestureRecognizer& Recognizer = Fingers[Finger];
				Recognizer = FPointerGestureRecognizer(FingerConfig);
				Recognizer.Press(Time, X, Y);
				if (bGuardSide)
				{
					Collect(Recognizer.Tick(Time), Events);
				}
			}
			return Events;
		}

		FEvents Move(int Finger, double Time, double X, double Y)
		{
			FEvents Events;
			if (IsValid(Finger))
			{
				Collect(Fingers[Finger].Move(Time, X, Y), Events);
			}
			return Events;
		}

		FEvents Release(int Finger, double Time)
		{
			FEvents Events;
			if (IsValid(Finger))
			{
				Collect(Fingers[Finger].Release(Time), Events);
			}
			return Events;
		}

		FEvents Tick(double Time)
		{
			FEvents Events;
			for (FPointerGestureRecognizer& Recognizer : Fingers)
			{
				Collect(Recognizer.Tick(Time), Events);
			}
			return Events;
		}

		// For when the app loses the screen and releases never arrive.
		FEvents CancelAll(double Time)
		{
			FEvents Events;
			if (GuardingFingers > 0)
			{
				Events.push_back({EGestureKind::HoldEnd, ESwipeDirection::None, Time, Time});
			}
			Fingers.fill(FPointerGestureRecognizer());
			GuardingFingers = 0;
			return Events;
		}

	private:
		static bool IsValid(int Finger) { return Finger >= 0 && Finger < MaxFingers; }

		// Several holding fingers are one guard: report only the first down and the last up.
		void Collect(const std::optional<FGestureEvent>& Event, FEvents& Out)
		{
			if (!Event)
			{
				return;
			}
			if (Event->Kind == EGestureKind::HoldBegin && ++GuardingFingers != 1)
			{
				return;
			}
			if (Event->Kind == EGestureKind::HoldEnd && --GuardingFingers != 0)
			{
				return;
			}
			Out.push_back(*Event);
		}

		FGestureConfig Config;
		std::array<FPointerGestureRecognizer, MaxFingers> Fingers;
		int GuardingFingers = 0;
	};
}
