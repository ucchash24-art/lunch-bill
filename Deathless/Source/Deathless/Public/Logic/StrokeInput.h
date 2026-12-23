#pragma once

// Engine-free. The player fights by drawing, and any drawing works: every straight part of it
// becomes a cut at that angle and every loop a spin. Bigger and richer drawings are stronger.
// When an attack is close, a line counts as soon as it has a direction, because timing
// matters. Otherwise the whole drawing is read when the finger lifts.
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
	enum class EStrokeEventKind { Tap, HoldBegin, HoldEnd, Cut, Stroke, Step };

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

	enum class EDrawnMove { Cut, Spin };

	struct FDrawnMove
	{
		EDrawnMove Kind = EDrawnMove::Cut;
		double Angle = 0.0; // cuts: radians, 0 is right and up is positive. Spins: +1 or -1
		double Reach = 1.0; // its share of the drawing's size
	};

	// What a drawing asks the character to do.
	struct FDrawing
	{
		static constexpr int MaxMoves = 8;
		EStrokeShape Shape = EStrokeShape::Line; // the nearest named shape, for seals and defence
		ESwipeDirection Direction = ESwipeDirection::None;
		ESwipeDirection Alternate = ESwipeDirection::None;
		std::array<FDrawnMove, MaxMoves> Moves{};
		int Count = 1;
		double Size = 0.0;
		double Power = 0.0; // 0 to 1
		int Tier = 1;       // 1 to 5
		int Link = 0;       // a live flick: its place in the flurry, 1 to 5. 0 for a whole drawing
		double Speed = 0.0; // a live flick: screen short sides per second

		bool HasSpin() const { return std::any_of(Moves.begin(), Moves.begin() + Count, [](const FDrawnMove& M) { return M.Kind == EDrawnMove::Spin; }); }
	};

	struct FStrokeEvent
	{
		EStrokeEventKind Kind = EStrokeEventKind::Tap;
		EStrokeShape Shape = EStrokeShape::None;
		ESwipeDirection Direction = ESwipeDirection::None;
		ESwipeDirection Alternate = ESwipeDirection::None;
		double OnsetTime = 0.0;
		double RecognizedTime = 0.0;
		FDrawing Drawing; // Stroke only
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

	// Reads any path. Nothing is refused: at worst it is a single cut.
	inline FDrawing ReadDrawing(const std::vector<FStrokePoint>& Path)
	{
		using namespace StrokeMath;
		FDrawing Out;
		double Length = 0.0;
		for (size_t I = 1; I < Path.size(); ++I) { Length += Distance(Path[I - 1], Path[I]); }
		if (Length < 1e-6)
		{
			return Out;
		}
		double MinX = Path[0].X, MaxX = MinX, MinY = Path[0].Y, MaxY = MinY;
		for (const FStrokePoint& Q : Path)
		{
			MinX = std::min(MinX, Q.X); MaxX = std::max(MaxX, Q.X);
			MinY = std::min(MinY, Q.Y); MaxY = std::max(MaxY, Q.Y);
		}
		const FStrokeReading Reading = ClassifyStroke(Path);
		Out.Shape = Reading.Shape;
		Out.Direction = Reading.Direction;
		Out.Alternate = Reading.Alternate;
		Out.Size = std::hypot(MaxX - MinX, MaxY - MinY);

		std::vector<FDrawnMove> Moves;
		const auto AddCut = [&](const FStrokePoint& A, const FStrokePoint& B)
		{
			Moves.push_back({EDrawnMove::Cut, std::atan2(B.Y - A.Y, B.X - A.X), Distance(A, B) / Out.Size});
		};
		if (Reading.Shape == EStrokeShape::Line)
		{
			AddCut(Path.front(), Path.back());
		}
		else
		{
			const std::vector<FStrokePoint> P = Resample(Path, Length, std::clamp(int(24.0 * Length / Out.Size), 33, 240));
			std::vector<size_t> At{0};
			Corners(P, 0, P.size() - 1, std::min(0.05 * Out.Size, 0.04), At);
			At.push_back(P.size() - 1);

			// A corner turns all at once; a curve does it gradually, however tight it is.
			const auto IsCorner = [&P](size_t K)
			{
				double Most = 0.0;
				for (size_t I = K - std::min(K, size_t(1)); I <= K + 1; ++I)
				{
					if (I >= 2 && I + 2 < P.size()) { Most = std::max(Most, std::abs(Turn(P[I - 2], P[I], P[I + 2]))); }
				}
				return Most > 1.25;
			};
			// Bends that keep curving the same way belong together. Far enough round, they are a spin.
			size_t From = 0;
			double Turned = 0.0;
			for (size_t I = 1; I < At.size(); ++I)
			{
				const bool bLast = I + 1 == At.size();
				const double T = bLast ? 0.0 : Turn(P[At[I - 1]], P[At[I]], P[At[I + 1]]);
				const bool bSmooth = !bLast && !IsCorner(At[I]);
				if (bSmooth && T * Turned >= 0.0) { Turned += T; continue; }
				if (std::abs(Turned) >= 3.5)
				{
					const int Spins = std::max(1, int((std::abs(Turned) + 2.0) / 6.2832));
					for (int K = 0; K < Spins; ++K) { Moves.push_back({EDrawnMove::Spin, Turned > 0.0 ? 1.0 : -1.0, 1.0}); }
				}
				else
				{
					AddCut(P[At[From]], P[At[I]]);
				}
				From = I;
				Turned = bSmooth ? T : 0.0;
			}
			// A wobble is not a second cut, and neither is a tiny hook.
			for (size_t I = 1; I < Moves.size();)
			{
				FDrawnMove& A = Moves[I - 1];
				const FDrawnMove& B = Moves[I];
				if (A.Kind == EDrawnMove::Cut && B.Kind == EDrawnMove::Cut && std::cos(A.Angle - B.Angle) > 0.88)
				{
					const double X = A.Reach * std::cos(A.Angle) + B.Reach * std::cos(B.Angle), Y = A.Reach * std::sin(A.Angle) + B.Reach * std::sin(B.Angle);
					A.Angle = std::atan2(Y, X);
					A.Reach = std::hypot(X, Y);
					Moves.erase(Moves.begin() + long(I));
				}
				else { ++I; }
			}
			while (Moves.size() > 1)
			{
				const auto Least = std::min_element(Moves.begin(), Moves.end(), [](const FDrawnMove& A, const FDrawnMove& B) { return A.Reach < B.Reach; });
				if (Least->Reach >= 0.15 && int(Moves.size()) <= FDrawing::MaxMoves) { break; }
				Moves.erase(Least);
			}
		}
		Out.Count = int(Moves.size());
		std::copy(Moves.begin(), Moves.end(), Out.Moves.begin());

		double Richness = -1.0;
		for (const FDrawnMove& M : Moves) { Richness += M.Kind == EDrawnMove::Spin ? 2.0 : 1.0; }
		Out.Power = 0.5 * std::clamp((Out.Size - 0.12) / 0.75, 0.0, 1.0) + 0.5 * std::clamp(Richness / 5.0, 0.0, 1.0);
		Out.Tier = std::min(5, 1 + int(Out.Power * 5.0));
		return Out;
	}

	// A plain cut in one direction, for keys, taps and quick lines.
	inline FDrawing PlainCut(ESwipeDirection Direction)
	{
		FDrawing D;
		D.Direction = Direction;
		D.Moves[0].Angle = Direction == ESwipeDirection::Up ? 1.5708 : Direction == ESwipeDirection::Down ? -1.5708 : Direction == ESwipeDirection::Left ? 3.1416 : 0.0;
		return D;
	}

	// One flick, performed the moment it is recognised. The fight decides its place in a flurry.
	inline FDrawing LiveCut(double Angle, double Speed)
	{
		FDrawing D;
		D.Link = 1;
		D.Speed = Speed;
		D.Moves[0].Angle = Angle;
		const auto [Main, Other] = SplitDirection(std::cos(Angle), std::sin(Angle));
		D.Direction = Main;
		D.Alternate = Other;
		return D;
	}

	inline FDrawing LiveSpin(double Sign)
	{
		FDrawing D;
		D.Link = 1;
		D.Shape = EStrokeShape::Circle;
		D.Moves[0] = {EDrawnMove::Spin, Sign, 1.0};
		return D;
	}

	// A tidy drawing of a named shape, for keyboards and gamepads.
	inline FDrawing TidyDrawing(EStrokeShape Shape, double Size = 0.35)
	{
		std::vector<std::pair<double, double>> C;
		switch (Shape)
		{
		case EStrokeShape::Vee:    C = {{0, 1}, {0.5, 0}, {1, 1}}; break;
		case EStrokeShape::Caret:  C = {{0, 0}, {0.5, 1}, {1, 0}}; break;
		case EStrokeShape::Zigzag: C = {{0, 1}, {1, 1}, {0, 0}, {1, 0}}; break;
		case EStrokeShape::Circle: for (int I = 0; I <= 24; ++I) { C.push_back({0.5 * std::sin(I * 0.2618), 0.5 * std::cos(I * 0.2618)}); } break;
		default:                   return PlainCut(ESwipeDirection::Right);
		}
		std::vector<FStrokePoint> Path;
		for (const auto& [X, Y] : C) { Path.push_back({0.0, X * Size, Y * Size}); }
		return ReadDrawing(Path);
	}

	struct FStrokeConfig
	{
		bool bLive = false;         // flick combat: cut as the finger moves, never wait for it to lift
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

		// bFeet: this finger moves the fighter. It only ever steps, so a thumb may rest on the glass.
		FEvents Press(int Index, double Time, double X, double Y, bool bFeet = false)
		{
			if (IsValid(Index))
			{
				Fingers[Index] = FFinger();
				Fingers[Index].bDown = true;
				Fingers[Index].bFeet = bFeet;
				Fingers[Index].PressTime = Time;
				Fingers[Index].HoldAt = {Time, X, Y};
				Fingers[Index].SpeedFrom = {Time, X, Y};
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
				F.SpeedFrom = Point;
				F.Path.front().Time = Time; // the stroke begins when the finger leaves this spot
				return Events;
			}
			if (!F.bMoving)
			{
				F.bMoving = true;
				F.bEverMoved = true;
			}

			if (Config.bLive && !F.bFeet && Loops(F, Point))
			{
				const double Sign = F.Turned > 0.0 ? 1.0 : -1.0;
				Events.push_back({EStrokeEventKind::Stroke, EStrokeShape::Circle, {}, {}, Time, Time, LiveSpin(Sign)});
				F.Turned = 0.0;
				F.bSpun = true;
				F.bCut = true;
				F.CutX = std::cos(F.Heading);
				F.CutY = std::sin(F.Heading);
				F.Path.assign(1, Point);
				F.LastStill = Point;
				return Events;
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
			if (Config.bLive || bThreat)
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
			if (Config.bLive)
			{
				// Too short to have fired yet, but a flick is a flick.
				const FStrokePoint& A = F.Path.front();
				const FStrokePoint& B = F.Path.back();
				if (F.bMoving && !F.bCut && StrokeMath::Distance(A, B) >= Config.Slop) { Cut(F, A, B, Events); }
			}
			else if (F.bMoving && !F.bCut && Length >= Config.CutDistance)
			{
				const FDrawing D = ReadDrawing(F.Path);
				Events.push_back({EStrokeEventKind::Stroke, D.Shape, D.Direction, D.Alternate, F.Path.front().Time, Time, D});
			}
			if (!F.bEverMoved && !F.bHolding && !F.bFeet)
			{
				Events.push_back({EStrokeEventKind::Tap, {}, {}, {}, F.PressTime, Time, {}});
			}
			if (F.bHolding) { EndHold(Time, Events); }
			return Events;
		}

		FEvents Tick(double Time)
		{
			FEvents Events;
			for (FFinger& F : Fingers)
			{
				if (F.bDown && !F.bFeet && !F.bHolding && !F.bEverMoved && Time - F.HoldAt.Time >= Config.HoldSeconds)
				{
					F.bHolding = true;
					if (++Holding == 1)
					{
						Events.push_back({EStrokeEventKind::HoldBegin, {}, {}, {}, F.HoldAt.Time, F.HoldAt.Time + Config.HoldSeconds, {}});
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
			bool bFeet = false;
			bool bHolding = false;
			bool bMoving = false;
			bool bEverMoved = false;
			bool bCut = false; // the current line has already counted as a cut
			double PressTime = 0.0;
			double CutX = 0.0;
			double CutY = 0.0;
			double Heading = 0.0; // for loops: the last direction, and how far it has turned
			double Turned = 0.0;
			bool bHeading = false;
			bool bSpun = false;
			FStrokePoint Turning;
			FStrokePoint LastStill;
			FStrokePoint HoldAt;
			FStrokePoint SpeedFrom; // where the finger really was when the stroke began
			std::vector<FStrokePoint> Path;
		};

		static bool IsValid(int Index) { return Index >= 0 && Index < MaxFingers; }

		void EndHold(double Time, FEvents& Events)
		{
			if (--Holding == 0) { Events.push_back({EStrokeEventKind::HoldEnd, {}, {}, {}, Time, Time, {}}); }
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

		// Has the finger gone smoothly round, almost to where it was heading at first?
		bool Loops(FFinger& F, const FStrokePoint& Point)
		{
			if (F.Turning.Time <= 0.0) { F.Turning = F.HoldAt; }
			const double D = StrokeMath::Distance(F.Turning, Point);
			if (D < 0.03)
			{
				return false;
			}
			const double Now = std::atan2(Point.Y - F.Turning.Y, Point.X - F.Turning.X);
			const double Step = F.bHeading ? std::remainder(Now - F.Heading, 6.283185307) : 0.0;
			F.Turning = Point;
			F.Heading = Now;
			F.bHeading = true;
			// A corner, or bending back the other way, is not part of a loop.
			const bool bSmooth = std::abs(Step) < 1.25 && (Step * F.Turned >= 0.0 || std::abs(Step) < 0.15);
			F.Turned = bSmooth ? F.Turned + Step : 0.0;
			F.bSpun = F.bSpun && bSmooth;
			// Curving round is still the same cut or spin. Only a real turn starts another.
			if (F.bSpun || (F.bCut && bSmooth && std::abs(Step) < 0.6))
			{
				F.CutX = std::cos(Now);
				F.CutY = std::sin(Now);
			}
			return std::abs(F.Turned) >= 3.8;
		}

		// By value: the path these points came from is about to be cleared.
		void Cut(FFinger& F, const FStrokePoint A, const FStrokePoint B, FEvents& Events)
		{
			const double X = B.X - A.X, Y = B.Y - A.Y, D = std::hypot(X, Y);
			const auto [Main, Other] = SplitDirection(X, Y);
			FStrokeEvent E{F.bFeet ? EStrokeEventKind::Step : EStrokeEventKind::Cut, EStrokeShape::Line, Main, Other, std::max(A.Time, B.Time - Config.MaxOnsetLead), B.Time, {}};
			const FStrokePoint& V = F.SpeedFrom.Time == A.Time ? F.SpeedFrom : A;
			E.Drawing = LiveCut(std::atan2(Y, X), StrokeMath::Distance(V, B) / std::max(0.004, B.Time - V.Time));
			Events.push_back(E);
			F.bCut = true;
			F.CutX = X / D;
			F.CutY = Y / D;
			F.Path.assign(1, B);
			F.LastStill = B;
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
			Cut(F, FStrokePoint(F.Path[From]), Point, Events);
		}

		FStrokeConfig Config;
		std::array<FFinger, MaxFingers> Fingers;
		int Holding = 0;
	};
}
