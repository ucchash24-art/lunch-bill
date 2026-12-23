#pragma once

// Engine-free. The player fights by drawing. A line is a cut; other shapes are techniques.
// When an attack is close, a line counts as soon as it has a direction, because timing
// matters. Otherwise the whole shape is read when the finger lifts.
// Distances: 1.0 = the short side of the screen, Y up. Times: seconds, one clock.

#include "Logic/GestureRecognizer.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <optional>
#include <utility>
#include <vector>

namespace Deathless
{
	enum class EStrokeShape { None, Line, Vee, Caret, Circle, Zigzag };
	enum class EStrokeEventKind { Tap, HoldBegin, HoldEnd, Cut, Stroke };

	struct FStrokePoint
	{
		double Time = 0.0;
		double X = 0.0;
		double Y = 0.0;
	};

	struct FStrokeReading
	{
		EStrokeShape Shape = EStrokeShape::None;
		ESwipeDirection Direction = ESwipeDirection::None; // lines only
		ESwipeDirection Alternate = ESwipeDirection::None; // a diagonal line means either
	};

	struct FStrokeEvent
	{
		EStrokeEventKind Kind = EStrokeEventKind::Tap;
		EStrokeShape Shape = EStrokeShape::None;
		ESwipeDirection Direction = ESwipeDirection::None;
		ESwipeDirection Alternate = ESwipeDirection::None;
		double OnsetTime = 0.0;
		double RecognizedTime = 0.0;
	};

	// The main direction, and a second one when the line is closer to a diagonal.
	inline std::pair<ESwipeDirection, ESwipeDirection> SplitDirection(double X, double Y)
	{
		const ESwipeDirection Horizontal = DominantDirection(X, 0.0);
		const ESwipeDirection Vertical = DominantDirection(0.0, Y);
		const bool bHorizontal = std::abs(X) >= std::abs(Y);
		const double Minor = std::min(std::abs(X), std::abs(Y));
		const double Major = std::max(std::abs(X), std::abs(Y));
		const bool bDiagonal = Minor > 0.414 * Major; // more than 22.5 degrees off the axis
		return {bHorizontal ? Horizontal : Vertical, bDiagonal ? (bHorizontal ? Vertical : Horizontal) : ESwipeDirection::None};
	}

	namespace StrokeMath
	{
		inline double Distance(const FStrokePoint& A, const FStrokePoint& B) { return std::hypot(B.X - A.X, B.Y - A.Y); }

		// Signed angle from one step to the next, in radians.
		inline double Turn(const FStrokePoint& A, const FStrokePoint& B, const FStrokePoint& C)
		{
			const double X1 = B.X - A.X, Y1 = B.Y - A.Y, X2 = C.X - B.X, Y2 = C.Y - B.Y;
			return std::atan2(X1 * Y2 - Y1 * X2, X1 * X2 + Y1 * Y2);
		}

		inline std::vector<FStrokePoint> Resample(const std::vector<FStrokePoint>& Path, double Length, int Count)
		{
			std::vector<FStrokePoint> Out{Path.front()};
			const double Step = Length / (Count - 1);
			double Carried = 0.0;
			for (size_t I = 1; I < Path.size(); ++I)
			{
				const double Segment = Distance(Path[I - 1], Path[I]);
				double At = Step - Carried;
				for (; At <= Segment && int(Out.size()) < Count - 1; At += Step)
				{
					const double U = At / Segment;
					Out.push_back({0.0, Path[I - 1].X + (Path[I].X - Path[I - 1].X) * U, Path[I - 1].Y + (Path[I].Y - Path[I - 1].Y) * U});
				}
				Carried = Segment - (At - Step);
			}
			Out.push_back(Path.back());
			return Out;
		}

		// Keeps only the corners that matter (Douglas-Peucker).
		inline void Corners(const std::vector<FStrokePoint>& P, size_t From, size_t To, double Tolerance, std::vector<size_t>& Out)
		{
			const double Length = Distance(P[From], P[To]);
			double Worst = 0.0;
			size_t At = From;
			for (size_t I = From + 1; I < To; ++I)
			{
				const double D = Length < 1e-9 ? Distance(P[From], P[I])
					: std::abs((P[To].X - P[From].X) * (P[From].Y - P[I].Y) - (P[From].X - P[I].X) * (P[To].Y - P[From].Y)) / Length;
				if (D > Worst) { Worst = D; At = I; }
			}
			if (Worst > Tolerance)
			{
				Corners(P, From, At, Tolerance, Out);
				Out.push_back(At);
				Corners(P, At, To, Tolerance, Out);
			}
		}
	}

	inline FStrokeReading ClassifyStroke(const std::vector<FStrokePoint>& Path)
	{
		using namespace StrokeMath;
		double Length = 0.0;
		for (size_t I = 1; I < Path.size(); ++I) { Length += Distance(Path[I - 1], Path[I]); }
		if (Path.size() < 2 || Length < 1e-6)
		{
			return {};
		}
		const std::vector<FStrokePoint> P = Resample(Path, Length, 33);
		double MinX = P[0].X, MaxX = P[0].X, MinY = P[0].Y, MaxY = P[0].Y;
		for (const FStrokePoint& Q : P)
		{
			MinX = std::min(MinX, Q.X); MaxX = std::max(MaxX, Q.X);
			MinY = std::min(MinY, Q.Y); MaxY = std::max(MaxY, Q.Y);
		}
		const double Size = std::hypot(MaxX - MinX, MaxY - MinY);
		const double Gap = Distance(P.front(), P.back());

		if (Gap > 0.88 * Length)
		{
			const auto [Main, Other] = SplitDirection(P.back().X - P.front().X, P.back().Y - P.front().Y);
			return {EStrokeShape::Line, Main, Other};
		}

		// Round shapes keep turning the same way. Steps of two smooth out a shaky hand.
		double Turned = 0.0;
		for (size_t I = 4; I < P.size(); I += 2) { Turned += Turn(P[I - 4], P[I - 2], P[I]); }
		if (std::abs(Turned) > 3.9)
		{
			return {EStrokeShape::Circle};
		}

		std::vector<size_t> At{0};
		Corners(P, 0, P.size() - 1, 0.13 * Size, At);
		At.push_back(P.size() - 1);
		int Reversals = 0;
		double LastTurn = 0.0;
		for (size_t I = 2; I < At.size(); ++I)
		{
			const double T = Turn(P[At[I - 2]], P[At[I - 1]], P[At[I]]);
			Reversals += LastTurn * T < 0.0;
			LastTurn = T;
		}
		if (Reversals > 0)
		{
			return {EStrokeShape::Zigzag};
		}
		if (At.size() > 3 && Gap < 0.35 * Size)
		{
			return {EStrokeShape::Circle};
		}
		// One bend: which side of its ends does it sit on?
		double Bend = 0.0;
		for (size_t I = 1; I + 1 < At.size(); ++I) { Bend += P[At[I]].Y - 0.5 * (P.front().Y + P.back().Y); }
		return {Bend < 0.0 ? EStrokeShape::Vee : EStrokeShape::Caret};
	}

	struct FStrokeConfig
	{
		double CutDistance = 0.05;  // a defensive line counts after this
		double Slop = 0.025;        // a stroke has begun after this
		double Still = 0.008;       // creeping further than this is drawing slowly, not holding
		double RestSeconds = 0.12;  // a still finger starts a new stroke after this
		double HoldSeconds = 0.18;
		double MaxOnsetLead = 0.10; // a slow line is judged on this much before it counted
		double Recent = 0.12;       // a cut takes its direction from the latest movement
	};

	class FStrokeInput
	{
	public:
		using FEvents = std::vector<FStrokeEvent>;
		static constexpr int MaxFingers = 10;

		explicit FStrokeInput(const FStrokeConfig& InConfig = {}) : Config(InConfig) {}

		FEvents Press(int Index, double Time, double X, double Y)
		{
			if (IsValid(Index))
			{
				Fingers[Index] = FFinger();
				Fingers[Index].bDown = true;
				Fingers[Index].PressTime = Time;
				Fingers[Index].HoldAt = {Time, X, Y};
				Fingers[Index].Path.push_back({Time, X, Y});
			}
			return {};
		}

		// bThreat: is an attack close enough that a line should defend right now?
		FEvents Move(int Index, double Time, double X, double Y, bool bThreat)
		{
			FEvents Events;
			if (!IsValid(Index) || !Fingers[Index].bDown)
			{
				return Events;
			}
			FFinger& F = Fingers[Index];
			const FStrokePoint Point{Time, X, Y};
			const FStrokePoint& Start = F.Path.front();
			const bool bStillAtStart = !F.bMoving && StrokeMath::Distance(Start, Point) < Config.Slop;
			if (bStillAtStart)
			{
				if (StrokeMath::Distance(F.HoldAt, Point) > Config.Still) { F.HoldAt = Point; }
				F.Path.front().Time = Time; // the stroke begins when the finger leaves this spot
				return Events;
			}
			if (!F.bMoving)
			{
				F.bMoving = true;
				F.bEverMoved = true;
			}

			// After a cut, carrying on the same way is still that cut. A turn starts something new.
			if (F.bCut)
			{
				const FStrokePoint& Anchor = F.Path.front();
				const double DX = X - Anchor.X, DY = Y - Anchor.Y, D = std::hypot(DX, DY);
				if (D < 0.4 * Config.Slop) { return Events; }
				if ((DX * F.CutX + DY * F.CutY) / D > 0.5)
				{
					F.Path.assign(1, Point);
					F.LastStill = Point;
					return Events;
				}
				F.bCut = false;
			}
			F.Path.push_back(Point);
			NoteRest(F, Point);
			if (bThreat)
			{
				TryCut(F, Point, Events);
			}
			return Events;
		}

		FEvents Release(int Index, double Time)
		{
			FEvents Events;
			if (!IsValid(Index) || !Fingers[Index].bDown)
			{
				return Events;
			}
			FFinger& F = Fingers[Index];
			F.bDown = false;
			double Length = 0.0;
			for (size_t I = 1; I < F.Path.size(); ++I) { Length += StrokeMath::Distance(F.Path[I - 1], F.Path[I]); }
			if (F.bMoving && !F.bCut && Length >= Config.CutDistance)
			{
				const FStrokeReading R = ClassifyStroke(F.Path);
				Events.push_back({EStrokeEventKind::Stroke, R.Shape, R.Direction, R.Alternate, F.Path.front().Time, Time});
			}
			else if (!F.bEverMoved && !F.bHolding)
			{
				Events.push_back({EStrokeEventKind::Tap, {}, {}, {}, F.PressTime, Time});
			}
			if (F.bHolding) { EndHold(Time, Events); }
			return Events;
		}

		FEvents Tick(double Time)
		{
			FEvents Events;
			for (FFinger& F : Fingers)
			{
				if (F.bDown && !F.bHolding && !F.bEverMoved && Time - F.HoldAt.Time >= Config.HoldSeconds)
				{
					F.bHolding = true;
					if (++Holding == 1)
					{
						Events.push_back({EStrokeEventKind::HoldBegin, {}, {}, {}, F.HoldAt.Time, F.HoldAt.Time + Config.HoldSeconds});
					}
				}
			}
			return Events;
		}

		// For when the app loses the screen and releases never arrive.
		FEvents CancelAll(double Time)
		{
			FEvents Events;
			if (Holding > 0) { Holding = 1; EndHold(Time, Events); }
			Fingers.fill(FFinger());
			return Events;
		}

	private:
		struct FFinger
		{
			bool bDown = false;
			bool bHolding = false;
			bool bMoving = false;
			bool bEverMoved = false;
			bool bCut = false; // the current line has already counted as a cut
			double PressTime = 0.0;
			double CutX = 0.0;
			double CutY = 0.0;
			FStrokePoint LastStill;
			FStrokePoint HoldAt;
			std::vector<FStrokePoint> Path;
		};

		static bool IsValid(int Index) { return Index >= 0 && Index < MaxFingers; }

		void EndHold(double Time, FEvents& Events)
		{
			if (--Holding == 0) { Events.push_back({EStrokeEventKind::HoldEnd, {}, {}, {}, Time, Time}); }
		}

		// Pausing mid-drag forgets what came before, so the next stroke is read on its own.
		void NoteRest(FFinger& F, const FStrokePoint& Point)
		{
			if (F.Path.size() == 2 || StrokeMath::Distance(F.LastStill, Point) >= Config.Still)
			{
				if (F.Path.size() > 2 && Point.Time - F.LastStill.Time >= 2.0 * Config.RestSeconds)
				{
					const FStrokePoint Before = F.Path[F.Path.size() - 2];
					F.Path = {Before, Point};
				}
				F.LastStill = Point;
			}
		}

		void TryCut(FFinger& F, const FStrokePoint& Point, FEvents& Events)
		{
			if (StrokeMath::Distance(F.Path.front(), Point) < Config.CutDistance && F.Path.size() < 4)
			{
				return;
			}
			double Travelled = 0.0;
			size_t From = F.Path.size() - 1;
			while (From > 0 && (Point.Time - F.Path[From - 1].Time <= Config.Recent || Travelled < Config.CutDistance))
			{
				Travelled += StrokeMath::Distance(F.Path[From - 1], F.Path[From]);
				--From;
			}
			const double X = Point.X - F.Path[From].X, Y = Point.Y - F.Path[From].Y;
			if (std::hypot(X, Y) < Config.CutDistance)
			{
				return;
			}
			const auto [Main, Other] = SplitDirection(X, Y);
			Events.push_back({EStrokeEventKind::Cut, EStrokeShape::Line, Main, Other, std::max(F.Path[From].Time, Point.Time - Config.MaxOnsetLead), Point.Time});
			F.bCut = true;
			F.CutX = X / std::hypot(X, Y);
			F.CutY = Y / std::hypot(X, Y);
			F.Path.assign(1, Point);
			F.LastStill = Point;
		}

		FStrokeConfig Config;
		std::array<FFinger, MaxFingers> Fingers;
		int Holding = 0;
	};
}
