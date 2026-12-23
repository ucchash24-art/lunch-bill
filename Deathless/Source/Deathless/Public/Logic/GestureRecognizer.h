#pragma once

// Engine-free: only the standard library, so Tests/ can build it without Unreal.
// Times are seconds on one monotonic clock. Positions are Y-up. Distances are in
// whatever unit the caller scales to; the defaults assume 1.0 = viewport height.

#include <cmath>
#include <deque>
#include <optional>

namespace Deathless
{
	enum class EGestureKind { Tap, HoldBegin, HoldEnd, Swipe };
	enum class ESwipeDirection { None, Up, Down, Left, Right };

	struct FGestureEvent
	{
		EGestureKind Kind = EGestureKind::Tap;
		ESwipeDirection Direction = ESwipeDirection::None;
		double OnsetTime = 0.0;      // when the player began the action
		double RecognizedTime = 0.0; // when it became unambiguous
	};

	struct FGestureConfig
	{
		double SwipeDistance = 0.06;
		double SwipeWindow = 0.25;  // the distance must be covered within this time
		double HoldSeconds = 0.18;
		double StickPress = 0.70;
		double StickRelease = 0.35; // lower than StickPress so jitter cannot double-fire
	};

	inline ESwipeDirection DominantDirection(double X, double Y)
	{
		if (X == 0.0 && Y == 0.0)
		{
			return ESwipeDirection::None;
		}
		if (std::abs(X) >= std::abs(Y))
		{
			return X > 0.0 ? ESwipeDirection::Right : ESwipeDirection::Left;
		}
		return Y > 0.0 ? ESwipeDirection::Up : ESwipeDirection::Down;
	}

	// Turns one press-drag-release pointer into taps, holds and swipes.
	// A swipe fires on crossing the distance, not on release. It can also fire out of a
	// hold, so a guarding player can deflect without letting go. After a swipe the pointer
	// must be released or come to rest before another can fire.
	class FPointerGestureRecognizer
	{
	public:
		explicit FPointerGestureRecognizer(const FGestureConfig& InConfig = {}) : Config(InConfig) {}

		void Press(double Time, double X, double Y)
		{
			if (bPressed)
			{
				return;
			}
			bPressed = true;
			bHolding = false;
			bSwiped = false;
			bSwipeArmed = true;
			PressTime = Time;
			History.clear();
			History.push_back({Time, X, Y});
		}

		std::optional<FGestureEvent> Move(double Time, double X, double Y)
		{
			if (!bPressed)
			{
				return std::nullopt;
			}
			History.push_back({Time, X, Y});
			Prune(Time);

			const FSample& Oldest = History.front();
			const double DX = X - Oldest.X;
			const double DY = Y - Oldest.Y;
			const double Distance = std::hypot(DX, DY);

			if (!bSwipeArmed)
			{
				RearmIfAtRest(Time);
				return std::nullopt;
			}
			if (Distance < Config.SwipeDistance)
			{
				return std::nullopt;
			}

			const FGestureEvent Event{EGestureKind::Swipe, DominantDirection(DX, DY), MotionOnset(), Time};
			bSwiped = true;
			bSwipeArmed = false;
			History.clear();
			History.push_back({Time, X, Y});
			return Event;
		}

		// Call once per frame: a hold has to begin even if the pointer never moves.
		std::optional<FGestureEvent> Tick(double Time)
		{
			if (!bPressed)
			{
				return std::nullopt;
			}
			// Repeat the last position so a motionless pointer still ages its history.
			const FSample Last = History.back();
			History.push_back({Time, Last.X, Last.Y});
			Prune(Time);
			if (!bSwipeArmed)
			{
				RearmIfAtRest(Time);
			}
			if (bHolding || bSwiped || Time - PressTime < Config.HoldSeconds)
			{
				return std::nullopt;
			}
			bHolding = true;
			return FGestureEvent{EGestureKind::HoldBegin, ESwipeDirection::None, PressTime, Time};
		}

		std::optional<FGestureEvent> Release(double Time)
		{
			if (!bPressed)
			{
				return std::nullopt;
			}
			bPressed = false;
			if (bHolding)
			{
				bHolding = false;
				return FGestureEvent{EGestureKind::HoldEnd, ESwipeDirection::None, Time, Time};
			}
			// A slow frame can release a long press before any Tick saw it; that is not a tap.
			if (bSwiped || Time - PressTime >= Config.HoldSeconds)
			{
				return std::nullopt;
			}
			return FGestureEvent{EGestureKind::Tap, ESwipeDirection::None, PressTime, Time};
		}

	private:
		struct FSample
		{
			double Time;
			double X;
			double Y;
		};

		void Prune(double Time)
		{
			while (History.size() > 1 && Time - History.front().Time > Config.SwipeWindow)
			{
				History.pop_front();
			}
		}

		// The last moment the pointer was still resting at the start of the window.
		double MotionOnset() const
		{
			const FSample& Oldest = History.front();
			double Onset = Oldest.Time;
			for (const FSample& Sample : History)
			{
				if (std::hypot(Sample.X - Oldest.X, Sample.Y - Oldest.Y) > Config.SwipeDistance * 0.15)
				{
					break;
				}
				Onset = Sample.Time;
			}
			return Onset;
		}

		void RearmIfAtRest(double Time)
		{
			const FSample& Oldest = History.front();
			const FSample& Newest = History.back();
			const double Moved = std::hypot(Newest.X - Oldest.X, Newest.Y - Oldest.Y);
			if (Time - Oldest.Time < Config.SwipeWindow * 0.5)
			{
				return;
			}
			if (Moved < Config.SwipeDistance * 0.25)
			{
				bSwipeArmed = true;
				const FSample Rest = Newest;
				History.clear();
				History.push_back(Rest);
			}
		}

		FGestureConfig Config;
		std::deque<FSample> History;
		double PressTime = 0.0;
		bool bPressed = false;
		bool bHolding = false;
		bool bSwiped = false;
		bool bSwipeArmed = true;
	};

	// Turns an analogue stick into one swipe per flick.
	class FStickFlickRecognizer
	{
	public:
		explicit FStickFlickRecognizer(const FGestureConfig& InConfig = {}) : Config(InConfig) {}

		std::optional<FGestureEvent> Update(double Time, double X, double Y)
		{
			const double Magnitude = std::hypot(X, Y);
			if (Magnitude <= Config.StickRelease)
			{
				bArmed = true;
				return std::nullopt;
			}
			if (!bArmed || Magnitude < Config.StickPress)
			{
				return std::nullopt;
			}
			bArmed = false;
			return FGestureEvent{EGestureKind::Swipe, DominantDirection(X, Y), Time, Time};
		}

	private:
		FGestureConfig Config;
		bool bArmed = true;
	};
}
