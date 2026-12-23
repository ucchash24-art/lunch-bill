#include "Logic/DefenseResolver.h"
#include "Logic/Exchange.h"
#include "Logic/Posture.h"
#include "TestSupport.h"

using namespace Deathless;

static FExchangeEffect EffectOf(EDefenseResult Result)
{
	FDefenseOutcome O;
	O.Result = Result; // default attack: 20 damage, 20 posture
	return ComputeEffect(O);
}

TEST(OnlyAHitCostsHealth)
{
	EXPECT(EffectOf(EDefenseResult::Hit).Damage > 0.0);
	EXPECT(Near(EffectOf(EDefenseResult::Guarded).Damage, 0.0));
	EXPECT(Near(EffectOf(EDefenseResult::GoodDeflect).Damage, 0.0));
	EXPECT(Near(EffectOf(EDefenseResult::PerfectDeflect).Damage, 0.0));
}

TEST(BetterDefencePressuresTheAttackerMore)
{
	const double Perfect = EffectOf(EDefenseResult::PerfectDeflect).AttackerPosture;
	const double Good = EffectOf(EDefenseResult::GoodDeflect).AttackerPosture;
	EXPECT(Perfect > Good && Good > 0.0);
	EXPECT(Near(EffectOf(EDefenseResult::Guarded).AttackerPosture, 0.0));
}

TEST(WorseDefenceCostsTheDefenderMorePosture)
{
	EXPECT(Near(EffectOf(EDefenseResult::PerfectDeflect).DefenderPosture, 0.0));
	const double Good = EffectOf(EDefenseResult::GoodDeflect).DefenderPosture;
	EXPECT(Good > 0.0 && Good < EffectOf(EDefenseResult::Guarded).DefenderPosture);
}

TEST(OnlyAPerfectDeflectOpensACounter)
{
	EXPECT(EffectOf(EDefenseResult::PerfectDeflect).bOpensCounter);
	EXPECT(!EffectOf(EDefenseResult::GoodDeflect).bOpensCounter);
	EXPECT(!EffectOf(EDefenseResult::Guarded).bOpensCounter);
}

TEST(ADeflectNeverBreaksTheDefender)
{
	EXPECT(!EffectOf(EDefenseResult::GoodDeflect).bCanBreakDefender);
	EXPECT(EffectOf(EDefenseResult::Guarded).bCanBreakDefender);
}

TEST(AnEvadeCostsNothingButPressuresNobody)
{
	for (const auto Result : {EDefenseResult::PerfectEvade, EDefenseResult::Evaded})
	{
		const FExchangeEffect E = EffectOf(Result);
		EXPECT(Near(E.Damage + E.DefenderPosture + E.AttackerPosture, 0.0));
		EXPECT(!E.bOpensCounter);
	}
	EXPECT(EffectOf(EDefenseResult::PerfectEvade).bOpensPunish);
	EXPECT(!EffectOf(EDefenseResult::Evaded).bOpensPunish);
}

enum class EStyle { Perfect, Good, Guard, Nothing };
struct FFightResult { int PlayerBrokeOn = 0; int EnemyBrokeOn = 0; double Damage = 0.0; };

// Forty plain attacks, 1.2 s apart, against a player who only ever does one thing.
static FFightResult Fight(EStyle Style)
{
	FDefenseResolver Defense;
	FPosture Player, Enemy;
	FFightResult Result;
	if (Style == EStyle::Guard)
	{
		Defense.BeginGuard(0.0, 0.0);
		Player.SetRecoveryScale(0.0, PostureRecoveryScale(1.0, true));
	}
	for (int I = 1; I <= 40; ++I)
	{
		FIncomingAttack A;
		A.Id = I;
		A.ContactTime = I * 1.2;
		Defense.AddAttack(A);
		const double Press = A.ContactTime - (Style == EStyle::Perfect ? 0.02 : 0.12);
		if (Style == EStyle::Perfect || Style == EStyle::Good) { Defense.Respond(A.Answer, Press, Press); }
		for (const FDefenseOutcome& O : Defense.Advance(A.ContactTime + 0.3))
		{
			const FExchangeEffect E = ComputeEffect(O);
			Result.Damage += E.Damage;
			if (Player.Add(O.Time, E.DefenderPosture, E.bCanBreakDefender) && !Result.PlayerBrokeOn) { Result.PlayerBrokeOn = I; }
			if (Enemy.Add(O.Time, E.AttackerPosture) && !Result.EnemyBrokeOn) { Result.EnemyBrokeOn = I; }
		}
	}
	return Result;
}

TEST(HoldingGuardForeverLosesTheFight)
{
	const FFightResult F = Fight(EStyle::Guard);
	EXPECT(F.PlayerBrokeOn > 2 && F.PlayerBrokeOn <= 10); // useful for a while, never a plan
	EXPECT(F.EnemyBrokeOn == 0);
}

TEST(PerfectPlayWinsFastest)
{
	const FFightResult Perfect = Fight(EStyle::Perfect);
	const FFightResult Good = Fight(EStyle::Good);
	EXPECT(Perfect.EnemyBrokeOn >= 3 && Perfect.EnemyBrokeOn <= 6);
	EXPECT(Good.EnemyBrokeOn > Perfect.EnemyBrokeOn);
	EXPECT(Perfect.PlayerBrokeOn == 0 && Good.PlayerBrokeOn == 0);
	EXPECT(Near(Perfect.Damage + Good.Damage, 0.0));
}

TEST(DoingNothingIsWorst)
{
	const FFightResult F = Fight(EStyle::Nothing);
	EXPECT(F.Damage >= 100.0);
	EXPECT(F.EnemyBrokeOn == 0);
}

RUN_ALL_TESTS()
