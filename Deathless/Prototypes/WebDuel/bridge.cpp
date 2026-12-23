// Runs the game's own rules in a browser. No rule lives here: it only passes numbers across.
#include "Logic/Duel.h"
#include "Logic/TouchGestures.h"

#include <emscripten.h>

#include <algorithm>
#include <memory>

using namespace Deathless;

namespace
{
	constexpr int Fields = 24;
	constexpr int MaxEvents = 128;
	double Buffer[Fields * MaxEvents];
	std::unique_ptr<FDuel> Duel;
	FTouchGestures Touches;
	double LastTime = 0.0;
	std::vector<std::array<double, 5>> Attempts; // direction, verdict, attack, error, busy

	void Flick(ESwipeDirection Direction, double Onset, double Now)
	{
		const FAttemptFeedback F = Duel->Flick(Direction, Onset, Now);
		Attempts.push_back({double(Direction), double(F.Verdict), double(F.AttackId), F.TimingError, double(F.Busy)});
	}

	void Send(const FTouchGestures::FEvents& Gestures)
	{
		for (const FGestureEvent& G : Gestures)
		{
			// Never behind what has already been played out; the onset still says when the hand moved.
			const double Now = std::max(G.RecognizedTime, LastTime);
			switch (G.Kind)
			{
			case EGestureKind::Tap: Duel->Tap(Now); break;
			case EGestureKind::HoldBegin: Duel->BeginGuard(G.OnsetTime, Now); break;
			case EGestureKind::HoldEnd: Duel->EndGuard(Now); break;
			case EGestureKind::Swipe: Flick(G.Direction, G.OnsetTime, Now); break;
			}
		}
	}
}

extern "C"
{
	EMSCRIPTEN_KEEPALIVE void start(int Seed, double WindowScale, double Latency)
	{
		FDuelConfig Config;
		Config.WindowScale = WindowScale;
		Config.Player.Defense.InputLatency = Latency;
		Duel = std::make_unique<FDuel>(unsigned(Seed), Config);
		Touches = FTouchGestures();
		Attempts.clear();
		LastTime = 0.0;
	}
	EMSCRIPTEN_KEEPALIVE void press(int Finger, double T, double X, double Y, int bGuard) { Send(Touches.Press(Finger, T, X, Y, bGuard != 0)); }
	EMSCRIPTEN_KEEPALIVE void move(int Finger, double T, double X, double Y) { Send(Touches.Move(Finger, T, X, Y)); }
	EMSCRIPTEN_KEEPALIVE void release(int Finger, double T) { Send(Touches.Release(Finger, T)); }
	EMSCRIPTEN_KEEPALIVE void cancelAll(double T) { Send(Touches.CancelAll(T)); }
	EMSCRIPTEN_KEEPALIVE void keyFlick(int Direction, double T) { Flick(ESwipeDirection(Direction), T, std::max(T, LastTime)); }
	EMSCRIPTEN_KEEPALIVE void keyTap(double T) { Duel->Tap(std::max(T, LastTime)); }
	EMSCRIPTEN_KEEPALIVE void keyGuard(int bDown, double T)
	{
		const double Now = std::max(T, LastTime);
		if (bDown) { Duel->BeginGuard(T, Now); } else { Duel->EndGuard(Now); }
	}

	// Plays the fight up to Now and writes what happened. Returns the number of events.
	EMSCRIPTEN_KEEPALIVE int advance(double Now)
	{
		Send(Touches.Tick(Now));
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
				double(E.Hit.Index), double(E.Hit.Count), E.Strike.Damage, double(E.Stance), double(E.Phase)};
			std::copy(Row, Row + Fields, Buffer + Fields * Count++);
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
