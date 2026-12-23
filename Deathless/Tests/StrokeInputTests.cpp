#include "Logic/StrokeInput.h"
#include "TestSupport.h"

#include <cmath>
#include <functional>

using namespace Deathless;

using EDir = ESwipeDirection;
using EKind = EStrokeEventKind;
using FEvents = FStrokeInput::FEvents;
using FPath = std::vector<FStrokePoint>;

// A hand-drawn version of some corners: uneven speed, wobble, a slight tilt.
static FPath Hand(const std::vector<std::pair<double, double>>& Corners, double Seconds, double Size, unsigned Seed, double Wobble = 0.025)
{
	const auto Random = [&Seed] { Seed = Seed * 1664525u + 1013904223u; return double(Seed >> 8) / 16777216.0 - 0.5; };
	const double Tilt = Random() * 0.3;
	const double Phase = Random() * 6.0;
	FPath Path;
	const int Steps = std::max(8, int(Seconds * 90));
	for (int I = 0; I <= Steps; ++I)
	{
		const double U = double(I) / Steps * double(Corners.size() - 1);
		const size_t K = std::min(size_t(U), Corners.size() - 2);
		double F = U - double(K);
		F = 0.5 * F + 0.5 * F * F * (3 - 2 * F);
		const double X = Corners[K].first + (Corners[K + 1].first - Corners[K].first) * F + Wobble * std::sin(U * 5 + Phase);
		const double Y = Corners[K].second + (Corners[K + 1].second - Corners[K].second) * F + Wobble * std::cos(U * 4 + Phase);
		Path.push_back({Seconds * I / Steps, Size * (X * std::cos(Tilt) - Y * std::sin(Tilt)), Size * (X * std::sin(Tilt) + Y * std::cos(Tilt))});
	}
	return Path;
}

static std::vector<std::pair<double, double>> Round(double Turn, double Start, bool bClockwise)
{
	std::vector<std::pair<double, double>> P;
	for (int I = 0; I <= 24; ++I)
	{
		const double A = Start + (bClockwise ? -1 : 1) * Turn * I / 24;
		P.push_back({0.5 * std::cos(A), 0.5 * std::sin(A)});
	}
	return P;
}

static int Misread(const std::vector<std::pair<double, double>>& Corners, EStrokeShape Shape)
{
	int Wrong = 0;
	for (unsigned Seed = 1; Seed <= 60; ++Seed)
	{
		for (const double Size : {0.15, 0.35, 0.8}) { Wrong += ClassifyStroke(Hand(Corners, 0.2 + 0.02 * Seed, Size, Seed)).Shape != Shape; }
	}
	return Wrong; // of 180
}

TEST(ReadsHandDrawnShapes)
{
	EXPECT(Misread({{0, 0}, {1, 0}}, EStrokeShape::Line) == 0);
	EXPECT(Misread({{0, 1}, {0.7, 0}}, EStrokeShape::Line) == 0);
	EXPECT(Misread({{0, 1}, {0.45, 0}, {0.9, 1}}, EStrokeShape::Vee) == 0);
	EXPECT(Misread({{0.9, 1}, {0.45, 0}, {0, 0.7}}, EStrokeShape::Vee) == 0);
	EXPECT(Misread({{0, 0}, {0.45, 1}, {0.9, 0}}, EStrokeShape::Caret) == 0);
	EXPECT(Misread({{0, 1}, {1, 1}, {0, 0}, {1, 0}}, EStrokeShape::Zigzag) <= 2);
	EXPECT(Misread({{0, 0}, {0.3, 0.8}, {0.6, 0}, {0.9, 0.8}}, EStrokeShape::Zigzag) <= 2);
	EXPECT(Misread({{0, 1}, {0.8, 0.8}, {0, 0.5}, {0.8, 0.25}, {0, 0}}, EStrokeShape::Zigzag) <= 2);
}

TEST(ReadsSloppyCircles)
{
	int Wrong = 0;
	for (const double Turn : {5.0, 6.28, 7.4}) { for (const double Start : {0.0, 1.6, 3.1, 4.7}) { for (const bool bClockwise : {false, true}) { Wrong += Misread(Round(Turn, Start, bClockwise), EStrokeShape::Circle); } } }
	EXPECT(Wrong <= 40); // of 4320
	EXPECT(Misread({{0, 0}, {1, 0}, {1, 1}, {0, 1}, {0, 0.05}}, EStrokeShape::Circle) == 0); // a box counts
}

TEST(DiagonalLinesOfferBothDirections)
{
	const auto Right = ClassifyStroke(Hand({{0, 0}, {1, 0.1}}, 0.2, 0.3, 3, 0.0));
	const auto Diagonal = SplitDirection(1.0, 0.8);
	EXPECT(Right.Direction == EDir::Right);
	EXPECT(Diagonal.first == EDir::Right && Diagonal.second == EDir::Up);
	EXPECT(SplitDirection(0.1, -1.0).first == EDir::Down && SplitDirection(0.1, -1.0).second == EDir::None);
}

static FEvents Draw(FStrokeInput& Input, const FPath& Path, double Start, const std::function<bool(double)>& Threat, bool bLift = true)
{
	FEvents All;
	const auto Add = [&All](const FEvents& E) { All.insert(All.end(), E.begin(), E.end()); };
	Add(Input.Press(0, Start, Path[0].X, Path[0].Y));
	for (const FStrokePoint& P : Path)
	{
		Add(Input.Move(0, Start + P.Time, P.X, P.Y, Threat(Start + P.Time)));
		Add(Input.Tick(Start + P.Time));
	}
	if (bLift) { Add(Input.Release(0, Start + Path.back().Time + 0.01)); }
	return All;
}

static const auto Calm = [](double) { return false; };
static const auto Danger = [](double) { return true; };

// The fault found on the first phone test: a line drawn at a natural pace became a guard.
TEST(LinesOfEverySpeedAndLengthCount)
{
	for (const double Seconds : {0.05, 0.12, 0.25, 0.45, 0.7, 1.0})
	{
		for (const double Length : {0.1, 0.2, 0.5})
		{
			for (const bool bThreat : {false, true})
			{
				FStrokeInput Input;
				const auto Events = Draw(Input, Hand({{0, 0}, {1, 0}}, Seconds, Length, 5, 0.0), 1.0, bThreat ? std::function<bool(double)>(Danger) : Calm);
				EXPECT(Events.size() == 1 && Events[0].Kind == (bThreat ? EKind::Cut : EKind::Stroke));
				EXPECT(Events.size() == 1 && Events[0].Direction == EDir::Right && Events[0].Shape == EStrokeShape::Line);
			}
		}
	}
}

TEST(ADefensiveCutFiresBeforeTheFingerLifts)
{
	FStrokeInput Input;
	const auto Events = Draw(Input, Hand({{0, 0}, {0, 1}}, 0.3, 0.4, 2, 0.0), 1.0, Danger, false);
	EXPECT(Events.size() == 1 && Events[0].Direction == EDir::Up && Events[0].RecognizedTime < 1.2);
	EXPECT(Events.size() == 1 && Events[0].RecognizedTime - Events[0].OnsetTime <= 0.1001);
}

TEST(OneUnbrokenStrokeCanDeflectTwice)
{
	FStrokeInput Input;
	const auto Events = Draw(Input, Hand({{0, 0}, {1, 0}, {0, 0.1}}, 0.6, 0.4, 2, 0.0), 1.0, Danger);
	EXPECT(Events.size() == 2 && Events[0].Direction == EDir::Right && Events[1].Direction == EDir::Left);
}

TEST(AShapeCanFlowOutOfADeflect)
{
	FStrokeInput Input;
	const auto Events = Draw(Input, Hand({{0, 0}, {1, 0}, {1.4, -1}, {1.8, 0}}, 0.8, 0.3, 2, 0.0), 1.0, [](double T) { return T < 1.2; });
	EXPECT(Events.size() == 2 && Events[0].Kind == EKind::Cut && Events[1].Kind == EKind::Stroke);
	EXPECT(Events.size() == 2 && Events[1].Shape == EStrokeShape::Vee);
}

TEST(TapsAndHoldsStillWork)
{
	FStrokeInput Input;
	Input.Press(0, 1.0, 0, 0);
	const auto Tap = Input.Release(0, 1.08);
	EXPECT(Tap.size() == 1 && Tap[0].Kind == EKind::Tap);

	Input.Press(0, 2.0, 0, 0);
	EXPECT(Input.Tick(2.1).empty());
	const auto Hold = Input.Tick(2.2);
	EXPECT(Hold.size() == 1 && Hold[0].Kind == EKind::HoldBegin && Near(Hold[0].OnsetTime, 2.0));
	const auto End = Input.Release(0, 2.6);
	EXPECT(End.size() == 1 && End[0].Kind == EKind::HoldEnd);
}

TEST(DrawingOutOfAHoldWorks)
{
	FStrokeInput Input;
	Input.Press(0, 1.0, 0, 0);
	Input.Tick(1.3);
	FEvents All;
	for (int I = 1; I <= 20; ++I) { for (const auto& E : Input.Move(0, 1.5 + I * 0.01, 0, I * 0.02, true)) { All.push_back(E); } }
	EXPECT(All.size() == 1 && All[0].Kind == EKind::Cut && All[0].Direction == EDir::Up && All[0].OnsetTime >= 1.5);
	const auto End = Input.Release(0, 1.8);
	EXPECT(End.size() == 1 && End[0].Kind == EKind::HoldEnd);
}

TEST(CancellingForgetsEverything)
{
	FStrokeInput Input;
	Input.Press(0, 1.0, 0, 0);
	Input.Tick(1.3);
	const auto End = Input.CancelAll(1.4);
	EXPECT(End.size() == 1 && End[0].Kind == EKind::HoldEnd);
	EXPECT(Input.Release(0, 1.5).empty() && Input.Move(0, 1.5, 1, 1, true).empty() && Input.Press(99, 1.0, 0, 0).empty());
}

RUN_ALL_TESTS()
