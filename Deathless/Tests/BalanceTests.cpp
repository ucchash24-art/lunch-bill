#include "Logic/PlayerCombat.h"
#include "TestSupport.h"

#include <algorithm>

using namespace Deathless;

using EDir = ESwipeDirection;

// Whole fights against a simple scripted enemy, to catch a strategy that is too good or useless.
// This checks the numbers only. It says nothing about how a fight feels.

struct FScriptedAttack { double Contact; EDir Deflect; EDir Evade; };
struct FInput { double Time; EDir Flick; bool bTap; };
struct FBalance { double EnemyBroken = 999; double EnemyDead = 999; double PlayerDead = 999; double PlayerBroken = 999; double Damage = 0; };

static constexpr double FightSeconds = 90.0;

static std::vector<FScriptedAttack> Script()
{
	const FScriptedAttack Families[] = {{0, EDir::Up, EDir::Left}, {0, EDir::Right, EDir::Down}, {0, EDir::Down, EDir::Up}, {0, EDir::Left, EDir::Down}};
	const double Gaps[] = {1.6, 1.3, 1.9, 0.45, 1.5, 1.7, 0.5}; // short gaps are two-hit combinations
	std::vector<FScriptedAttack> Attacks;
	double Time = 1.0;
	for (int I = 0; Time < FightSeconds; ++I)
	{
		FScriptedAttack A = Families[(I * 3 + I / 4) % 4];
		A.Contact = Time;
		Attacks.push_back(A);
		Time += Gaps[I % 7];
	}
	return Attacks;
}

static EEnemyStance StanceAt(const std::vector<FScriptedAttack>& Attacks, double Time)
{
	EEnemyStance Stance = EEnemyStance::Guarding;
	for (const auto& A : Attacks)
	{
		const double Until = A.Contact - Time;
		if (Until > -0.6 && Until < -0.05) { Stance = EEnemyStance::Recovering; }
		if (Until >= 0.15 && Until < 0.5) { Stance = EEnemyStance::WindingUp; }
		if (Until >= -0.05 && Until < 0.15) { return EEnemyStance::Striking; }
	}
	return Stance;
}

static FBalance Fight(std::vector<FInput> Inputs, bool bGuard = false)
{
	const auto Attacks = Script();
	FPlayerCombat Player;
	FPostureConfig BossPosture; // the Ronin's starting values
	BossPosture.Max = 300.0;
	FPosture EnemyPosture(BossPosture);
	double EnemyHealth = 300.0;
	FBalance Result;
	for (size_t I = 0; I < Attacks.size(); ++I)
	{
		FIncomingAttack A;
		A.Id = int(I);
		A.ContactTime = Attacks[I].Contact;
		A.Answer = Attacks[I].Deflect;
		A.EvadeDirections = DirectionBit(Attacks[I].Evade);
		Player.AddAttack(A);
	}
	if (bGuard) { Player.BeginGuard(0.0, 0.0); }
	std::stable_sort(Inputs.begin(), Inputs.end(), [](const auto& A, const auto& B) { return A.Time < B.Time; });

	size_t Next = 0;
	for (int Frame = 1; Frame <= FightSeconds * 60; ++Frame)
	{
		const double Now = Frame / 60.0;
		for (; Next < Inputs.size() && Inputs[Next].Time <= Now; ++Next)
		{
			const FInput& In = Inputs[Next];
			if (In.bTap) { Player.Tap(In.Time); } else { Player.Flick(In.Flick, In.Time, In.Time); }
		}
		for (const auto& E : Player.Advance(Now))
		{
			double Posture = 0.0;
			if (E.Type == ECombatEvent::Defended) { Posture = E.Effect.AttackerPosture; Result.Damage += E.Effect.Damage; }
			if (E.Type == ECombatEvent::PostureBroken) { Result.PlayerBroken = std::min(Result.PlayerBroken, E.Time); }
			if (E.Type == ECombatEvent::Defeated) { Result.PlayerDead = E.Time; }
			if (E.Type == ECombatEvent::StrikeLanded)
			{
				const auto Effect = ComputeStrikeEffect(E.Strike.Kind, StanceAt(Attacks, E.Time));
				Posture = Effect.EnemyPosture;
				EnemyHealth -= Effect.Damage;
				if (EnemyHealth <= 0.0) { Result.EnemyDead = std::min(Result.EnemyDead, E.Time); }
			}
			if (EnemyPosture.Add(E.Time, Posture)) { Result.EnemyBroken = std::min(Result.EnemyBroken, E.Time); }
		}
	}
	return Result;
}

static FBalance Skilled(bool bEvade, bool bTap)
{
	std::vector<FInput> Inputs;
	for (const auto& A : Script())
	{
		Inputs.push_back({A.Contact - 0.04, bEvade ? A.Evade : A.Deflect, false});
		if (bTap) { Inputs.push_back({A.Contact + 0.05, EDir::None, true}); }
	}
	return Fight(Inputs);
}

static FBalance Rhythm(double Interval, bool bTap, EDir Direction)
{
	std::vector<FInput> Inputs;
	for (double T = 0.1; T < FightSeconds; T += Interval) { Inputs.push_back({T, Direction, bTap}); }
	return Fight(Inputs);
}

TEST(SkilledPlayWinsWithoutBeingTouched)
{
	EXPECT(Near(Skilled(false, true).Damage + Skilled(true, true).Damage, 0.0));
	EXPECT(Skilled(false, true).EnemyBroken < 15.0);
	EXPECT(Skilled(true, true).EnemyDead < 30.0);
}

TEST(DeflectingAndEvadingWinDifferently)
{
	const FBalance Deflect = Skilled(false, true);
	const FBalance Evade = Skilled(true, true);
	EXPECT(Deflect.EnemyBroken < Deflect.EnemyDead); // deflects break posture
	EXPECT(Evade.EnemyDead < Evade.EnemyBroken);     // evades wear down health
}

TEST(CounteringIsBetterThanOnlyDefending)
{
	EXPECT(Skilled(false, true).EnemyBroken < 0.75 * Skilled(false, false).EnemyBroken);
	EXPECT(Skilled(true, false).EnemyDead > FightSeconds); // stepping away alone never wins
}

TEST(HoldingGuardLosesTheDuel)
{
	const FBalance F = Fight({}, true);
	EXPECT(F.PlayerBroken < 20.0 && F.PlayerDead < FightSeconds);
	EXPECT(F.EnemyBroken > FightSeconds && F.EnemyDead > FightSeconds);
}

// Every steady rhythm from 50 ms to 1.2 s, for tapping and for each flick direction.
TEST(NoButtonMashingRhythmWins)
{
	for (int Interval = 50; Interval < 1200; Interval += 10)
	{
		for (const EDir Direction : {EDir::None, EDir::Up, EDir::Down, EDir::Left, EDir::Right})
		{
			const FBalance F = Rhythm(Interval / 1000.0, Direction == EDir::None, Direction);
			EXPECT(F.PlayerDead < FightSeconds);
			EXPECT(F.EnemyBroken > F.PlayerDead && F.EnemyDead > F.PlayerDead);
		}
	}
}

RUN_ALL_TESTS()
