#include "Logic/Strike.h"
#include "TestSupport.h"

using namespace Deathless;

using EKind = EStrikeKind;
using EStance = EEnemyStance;

TEST(GuardingEnemyTakesPostureButNoDamage)
{
	const auto E = ComputeStrikeEffect(EKind::Attack, EStance::Guarding);
	EXPECT(Near(E.Damage, 0.0) && E.EnemyPosture > 0.0);
	EXPECT(ComputeStrikeEffect(EKind::Attack, EStance::Recovering).Damage > 0.0);
}

TEST(CounterIsForPostureAndPunishIsForHealth)
{
	const auto Counter = ComputeStrikeEffect(EKind::Counter, EStance::Recovering);
	const auto Punish = ComputeStrikeEffect(EKind::Punish, EStance::Recovering);
	EXPECT(Counter.EnemyPosture > Punish.EnemyPosture);
	EXPECT(Punish.Damage > Counter.Damage);
	const auto Attack = ComputeStrikeEffect(EKind::Attack, EStance::Recovering);
	EXPECT(Counter.EnemyPosture > Attack.EnemyPosture && Punish.Damage > Attack.Damage);
}

TEST(OnlyACounterInterruptsAndOnlyBeforeTheStrike)
{
	EXPECT(ComputeStrikeEffect(EKind::Counter, EStance::WindingUp).bInterrupts);
	EXPECT(!ComputeStrikeEffect(EKind::Counter, EStance::Striking).bInterrupts);
	EXPECT(!ComputeStrikeEffect(EKind::Attack, EStance::WindingUp).bInterrupts);
	EXPECT(!ComputeStrikeEffect(EKind::Punish, EStance::WindingUp).bInterrupts);
}

TEST(CounterGetsThroughAGuard)
{
	EXPECT(ComputeStrikeEffect(EKind::Counter, EStance::Guarding).Damage > 0.0);
	EXPECT(Near(ComputeStrikeEffect(EKind::Punish, EStance::Guarding).Damage, 0.0));
}

TEST(DeathblowNeedsABrokenEnemy)
{
	EXPECT(ComputeStrikeEffect(EKind::Deathblow, EStance::Broken).bDeathblow);
	for (const auto Stance : {EStance::Guarding, EStance::WindingUp, EStance::Striking, EStance::Recovering})
	{
		const auto E = ComputeStrikeEffect(EKind::Deathblow, Stance);
		const auto Plain = ComputeStrikeEffect(EKind::Attack, Stance);
		EXPECT(!E.bDeathblow && Near(E.Damage, Plain.Damage) && Near(E.EnemyPosture, Plain.EnemyPosture));
	}
}

TEST(TimingsAreInOrderAndCounterIsFastest)
{
	for (const auto Kind : {EKind::Attack, EKind::Counter, EKind::Punish, EKind::Deathblow})
	{
		const FStrikeTiming T = StrikeTiming(Kind);
		EXPECT(T.CancelUntil < T.Contact && T.Contact < T.FreeFrom);
		if (Kind != EKind::Counter) { EXPECT(StrikeTiming(EKind::Counter).Contact < T.Contact); }
	}
}

RUN_ALL_TESTS()
