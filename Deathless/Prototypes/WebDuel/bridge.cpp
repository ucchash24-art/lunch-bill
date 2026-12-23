// Runs the game's own rules in a browser. No rule lives here: it only passes numbers across.
#include "Logic/Duel.h"
#include "Logic/StrokeInput.h"

#include <emscripten.h>

#include <algorithm>
#include <memory>

using namespace Deathless;

namespace
{
	constexpr int Fields = 56;
	constexpr int MaxEvents = 128;
	double Buffer[Fields * MaxEvents];
	std::unique_ptr<FDuel> Duel;
	FStrokeInput Strokes;
	double LastTime = 0.0;
	constexpr double QuickCutLead = 0.34; // a line this close to a blow defends at once
	std::vector<std::array<double, 11>> Attempts; // direction, verdict, attack, error, busy, shape, from a cut, tier, parts, spins, size

	void Note(ESwipeDirection Direction, const FAttemptFeedback& F, EStrokeShape Shape, bool bCut, const FDrawing& D = {})
	{
		int Spins = 0;
		for (int I = 0; I < D.Count; ++I) { Spins += D.Moves[size_t(I)].Kind == EDrawnMove::Spin; }
		Attempts.push_back({double(Direction), double(F.Verdict), double(F.AttackId), F.TimingError, double(F.Busy), double(Shape), double(bCut), double(D.Tier), double(D.Count), double(Spins), D.Size});
	}

	void Send(const FStrokeInput::FEvents& Events)
	{
		for (const FStrokeEvent& E : Events)
		{
			// Never behind what has already been played out; the onset still says when the hand moved.
			const double Now = std::max(E.RecognizedTime, LastTime);
			switch (E.Kind)
			{
			case EStrokeEventKind::Tap: Duel->Tap(Now); break;
			case EStrokeEventKind::HoldBegin: Duel->BeginGuard(E.OnsetTime, Now); break;
			case EStrokeEventKind::HoldEnd: Duel->EndGuard(Now); break;
			case EStrokeEventKind::Cut: Note(E.Direction, Duel->Flick(E.Direction, E.OnsetTime, Now, E.Alternate), E.Shape, true); break;
			case EStrokeEventKind::Stroke: Note(E.Direction, Duel->Draw(E.Drawing, E.OnsetTime, Now), E.Shape, false, E.Drawing); break;
			}
		}
	}
}

extern "C"
{
	EMSCRIPTEN_KEEPALIVE void start(int Seed, double WindowScale, double Latency, int bPractice)
	{
		FDuelConfig Config;
		Config.WindowScale = WindowScale;
		Config.bPractice = bPractice != 0;
		Config.Player.Defense.InputLatency = Latency;
		Duel = std::make_unique<FDuel>(unsigned(Seed), Config);
		Strokes = FStrokeInput();
		Attempts.clear();
		LastTime = 0.0;
	}
	EMSCRIPTEN_KEEPALIVE void press(int Finger, double T, double X, double Y) { Send(Strokes.Press(Finger, T, X, Y)); }
	EMSCRIPTEN_KEEPALIVE void move(int Finger, double T, double X, double Y) { Send(Strokes.Move(Finger, T, X, Y, Duel->GetPlayer().WantsQuickCut(std::max(T, LastTime), QuickCutLead))); }
	EMSCRIPTEN_KEEPALIVE void release(int Finger, double T) { Send(Strokes.Release(Finger, T)); }
	EMSCRIPTEN_KEEPALIVE void cancelAll(double T) { Send(Strokes.CancelAll(T)); }
	EMSCRIPTEN_KEEPALIVE void keyFlick(int Direction, double T) { Note(ESwipeDirection(Direction), Duel->Flick(ESwipeDirection(Direction), T, std::max(T, LastTime)), EStrokeShape::Line, true); }
	EMSCRIPTEN_KEEPALIVE void keyShape(int Shape, double T) { const FDrawing D = TidyDrawing(EStrokeShape(Shape), 0.7); Note(ESwipeDirection::None, Duel->Draw(D, T, std::max(T, LastTime)), D.Shape, false, D); }
	EMSCRIPTEN_KEEPALIVE void keyTap(double T) { Duel->Tap(std::max(T, LastTime)); }
	EMSCRIPTEN_KEEPALIVE void keyGuard(int bDown, double T)
	{
		const double Now = std::max(T, LastTime);
		if (bDown) { Duel->BeginGuard(T, Now); } else { Duel->EndGuard(Now); }
	}

	// Plays the fight up to Now and writes what happened. Returns the number of events.
	EMSCRIPTEN_KEEPALIVE int advance(double Now)
	{
		Send(Strokes.Tick(Now));
		int Count = 0;
		for (const auto& A : Attempts)
		{
			if (Count == MaxEvents) { break; }
			double* Out = Buffer + Fields * Count++;
			std::fill(Out, Out + Fields, 0.0);
			Out[0] = -1.0;
			std::copy(A.begin(), A.end(), Out + 1);
		}
		Attempts.clear();
		for (const FDuelEvent& E : Duel->Advance(Now))
		{
			if (Count == MaxEvents) { break; }
			const double Row[Fields] = {
				double(E.Type), E.Time, double(E.Player.Type), double(E.Player.Defense.Result), double(E.Player.Defense.Reason),
				double(E.Player.Defense.Attack.Id), E.Player.Defense.TimingError, double(E.Player.Defense.Busy),
				double(E.Player.Strike.Kind), double(E.Player.Strike.Direction), double(E.Player.Strike.Chain),
				E.Player.Strike.StartTime, E.Player.Strike.ContactTime,
				double(E.Hit.Id), double(E.Hit.Family), double(E.Hit.bFeint), double(E.Hit.FeintAs), E.Hit.StartTime, E.Hit.ContactTime,
				double(E.Hit.Index), double(E.Hit.Count), E.Strike.Damage, double(E.Stance), double(E.Phase),
				double(E.Hit.Sigil), double(E.Player.Strike.Drawing.Shape), double(E.Player.Strike.Hit), double(E.Player.Strike.Drawing.Tier),
				E.Player.Strike.Drawing.Power, E.Player.Strike.Drawing.Size, double(E.Player.Strike.Drawing.Count)};
			double* Out = Buffer + Fields * Count++;
			std::copy(Row, Row + Fields, Out);
			for (int I = 0; I < FDrawing::MaxMoves; ++I)
			{
				const FDrawnMove& M = E.Player.Strike.Drawing.Moves[size_t(I)];
				Out[31 + I * 3] = double(M.Kind);
				Out[32 + I * 3] = M.Angle;
				Out[33 + I * 3] = M.Reach;
			}
		}
		LastTime = std::max(LastTime, Now);
		return Count;
	}
	EMSCRIPTEN_KEEPALIVE double* events() { return Buffer; }
	EMSCRIPTEN_KEEPALIVE double enemyHealth() { return Duel->GetEnemyHealth(); }
	EMSCRIPTEN_KEEPALIVE double enemyPosture() { return Duel->GetEnemyPosture(); }
	EMSCRIPTEN_KEEPALIVE double playerHealth() { return Duel->GetPlayer().GetHealth() / 100.0; }
	EMSCRIPTEN_KEEPALIVE double playerPosture() { return Duel->GetPlayer().GetPosture().GetValue() / 100.0; }
}
