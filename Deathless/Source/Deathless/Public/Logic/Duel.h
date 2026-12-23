#pragma once

// Engine-free. One whole fight against the Ronin: the player, his patterns, his health and
// posture, three phases and the deathblows between them.

#include "Logic/EnemyDirector.h"
#include "Logic/PlayerCombat.h"

#include <cmath>
#include <vector>

namespace Deathless
{
	enum class EDuelEvent { Player, AttackPlanned, StrikeResolved, AttackInterrupted, EnemyBroken, EnemyRecovered, PhaseWon, Victory, Defeat };

	struct FPlannedHit
	{
		int Id = 0;
		EAttackFamily Family = EAttackFamily::Overhead;
		bool bFeint = false;
		EAttackFamily FeintAs = EAttackFamily::Overhead;
		double StartTime = 0.0;
		double ContactTime = 0.0;
		EStrokeShape Sigil = EStrokeShape::None;
		int Index = 0;
		int Count = 1;
	};

	struct FDuelEvent
	{
		EDuelEvent Type = EDuelEvent::Player;
		double Time = 0.0;
		FCombatEvent Player;  // Player and StrikeResolved
		FPlannedHit Hit;      // AttackPlanned
		FStrikeEffect Strike; // StrikeResolved
		EEnemyStance Stance = EEnemyStance::Guarding;
		int Phase = 1;
		int Flank = 0; // where the player stood: -1 or 1 is beside him
	};

	struct FDuelConfig
	{
		// Drawing a technique takes longer than pressing a button, so openings last longer.
		FDuelConfig() { Player.CounterSeconds = 0.9; Player.PunishSeconds = 0.8; Player.Defense.bAnyDirection = true; Player.Defense.bFeetApart = true; Player.Defense.SigilLead = 3.0; }

		FPlayerCombatConfig Player;
		double WindowScale = 1.0;    // difficulty and accessibility
		bool bPractice = false;      // he stands and takes it; nobody loses
		double EnemyHealth = 150.0;  // phase 1; each later phase adds EnemyPerPhase
		double EnemyPosture = 200.0;
		double EnemyPerPhase = 50.0;
		double BrokenSeconds = 4.5;  // long enough to draw a finisher
		double SealBacklash = 25.0;  // extra posture when his own seal is broken
		double HealOnPhase = 50.0;
		int Phases = 3;
	};

	class FDuel
	{
	public:
		explicit FDuel(unsigned Seed, const FDuelConfig& InConfig = {}) : Config(InConfig), Player(InConfig.Player), Director(Seed)
		{
			ResetEnemy();
		}

		FAttemptFeedback Flick(ESwipeDirection Direction, double Onset, double Recognized, ESwipeDirection Alternate = ESwipeDirection::None)
		{
			AdvanceTo(Recognized);
			return bOver ? FAttemptFeedback{} : Player.Flick(Direction, Onset, Recognized, Alternate);
		}
		FAttemptFeedback Draw(const FDrawing& Drawing, double Onset, double Recognized)
		{
			AdvanceTo(Recognized);
			return bOver ? FAttemptFeedback{} : Player.Draw(Drawing, Onset, Recognized);
		}
		FAttemptFeedback Flick(const FDrawing& Cut, double Onset, double Recognized)
		{
			AdvanceTo(Recognized);
			return bOver ? FAttemptFeedback{} : Player.Flick(Cut, Onset, Recognized);
		}
		FAttemptFeedback Step(ESwipeDirection Direction, double Onset, double Recognized)
		{
			AdvanceTo(Recognized);
			return bOver ? FAttemptFeedback{} : Player.Step(Direction, Onset, Recognized);
		}
		void Attack(const FDrawing& Drawing, double Time)
		{
			AdvanceTo(Time);
			if (!bOver) { Player.Attack(Drawing, Time); }
		}
		void Tap(double Time)
		{
			AdvanceTo(Time);
			if (!bOver) { Player.Tap(Time); }
		}
		void BeginGuard(double Onset, double Recognized)
		{
			AdvanceTo(Recognized);
			Player.BeginGuard(Onset, Recognized);
		}
		void EndGuard(double Time)
		{
			AdvanceTo(Time);
			Player.EndGuard(Time);
		}

		std::vector<FDuelEvent> Advance(double Now)
		{
			AdvanceTo(Now);
			std::vector<FDuelEvent> Result;
			Result.swap(Events);
			return Result;
		}

		const FPlayerCombat& GetPlayer() const { return Player; }
		double GetEnemyHealth() const { return std::max(0.0, EnemyHealth) / MaxEnemyHealth(); }      // 0 to 1
		double GetEnemyPosture() const { return bBroken ? 1.0 : Posture.GetValue() / MaxEnemyPosture(); } // 0 to 1
		int GetPhase() const { return Phase; }
		// Beside him, and he has not turned yet: -1 left, 1 right, 0 when he faces you.
		int GetFlank() const { return Flank; }
		bool IsOver() const { return bOver; }

	private:
		static constexpr double TicksPerSecond = 240.0;

		// Both fighters react to each other, so the fight runs on a fixed tick.
		void AdvanceTo(double Now)
		{
			while (!bOver && double(Tick + 1) / TicksPerSecond <= Now + TimeTolerance)
			{
				++Tick;
				Step(double(Tick) / TicksPerSecond);
			}
		}

		void Step(double Now)
		{
			for (const FCombatEvent& Event : Player.Advance(Now))
			{
				OnPlayer(Event);
				if (bOver) { return; }
			}
			FaceThePlayer(Now);
			Posture.Advance(Now);
			if (bBroken && Now >= BrokenUntil)
			{
				// He survived the opening: he rises, still weakened.
				bBroken = false;
				EnemyHealth = std::max(EnemyHealth, MaxEnemyHealth() * 0.25);
				Posture = MakePosture();
				Posture.Add(Now, MaxEnemyPosture() * 0.4, false);
				NextPatternAt = Now + 0.7;
				Emit(EDuelEvent::EnemyRecovered, Now);
			}
			if (!bBroken && !Config.bPractice && Now >= NextPatternAt)
			{
				StartPattern(Now);
			}
		}

		void OnPlayer(const FCombatEvent& Event)
		{
			FDuelEvent& Out = Emit(EDuelEvent::Player, Event.Time);
			Out.Player = Event;
			switch (Event.Type)
			{
			case ECombatEvent::Defended:
				HitPosture(Event.Time, Event.Effect.AttackerPosture);
				if (Event.Defense.Attack.Sigil != EStrokeShape::None && Event.Defense.Result == EDefenseResult::PerfectDeflect)
				{
					HitPosture(Event.Time, Config.SealBacklash);
				}
				break;
			case ECombatEvent::StrikeStarted:
				if (bBroken && Event.Strike.Kind == EStrikeKind::Deathblow)
				{
					BrokenUntil = std::max(BrokenUntil, Event.Strike.ContactTime + 0.1);
				}
				if (Event.Strike.Kind == EStrikeKind::Counter || Event.Strike.Kind == EStrikeKind::Punish)
				{
					// He gives ground until the last cut has landed. An attack already begun is not changed.
					const FStrikeTiming T = StrikeTiming(Event.Strike.Kind, Event.Strike.Drawing);
					const bool bMoreToCome = Event.Strike.Drawing.Link > 0 && Event.Strike.Drawing.Link < 5;
					const double Until = Event.Time + T.Contact + T.HitGap * (T.Hits - 1) + (bMoreToCome ? 0.50 : 0.25);
					NextPatternAt = std::max(NextPatternAt, Until);
					// Reeling from a flurry, he cannot get his guard back up until it ends.
					const EEnemyStance Stance = StanceAt(Event.Time);
					if (Event.Strike.Drawing.Link > 0 && (Stance == EEnemyStance::Recovering || Stance == EEnemyStance::Guarding))
					{
						StunnedUntil = std::max(StunnedUntil, Until);
					}
				}
				break;
			case ECombatEvent::Stepped:
				if (Event.Step == ESwipeDirection::Left || Event.Step == ESwipeDirection::Right)
				{
					if (!CanTurn(Event.Time)) { Flank = std::clamp(Flank + (Event.Step == ESwipeDirection::Right ? 1 : -1), -1, 1); }
				}
				break;
			case ECombatEvent::StrikeLanded:
				ResolveStrike(Event);
				break;
			case ECombatEvent::Defeated:
				bOver = true;
				Emit(EDuelEvent::Defeat, Event.Time);
				break;
			default:
				break;
			}
		}

		void ResolveStrike(const FCombatEvent& Event)
		{
			const EEnemyStance Stance = StanceAt(Event.Time);
			const FStrikeEffect Effect = ComputeStrikeEffect(Event.Strike.Kind, Stance, Event.Strike.Drawing, Flank != 0);
			FDuelEvent& Out = Emit(EDuelEvent::StrikeResolved, Event.Time);
			Out.Player = Event;
			Out.Strike = Effect;
			Out.Stance = Stance;

			if (Config.bPractice)
			{
				return;
			}
			if (Effect.bDeathblow)
			{
				WinPhase(Event.Time);
				return;
			}
			if (Effect.bInterrupts)
			{
				CancelPattern();
				StunnedUntil = Event.Time + 0.8;
				NextPatternAt = StunnedUntil + 0.3;
				Emit(EDuelEvent::AttackInterrupted, Event.Time);
			}
			EnemyHealth -= Effect.Damage;
			if (EnemyHealth <= 0.0 && !bBroken)
			{
				Break(Event.Time);
				return;
			}
			HitPosture(Event.Time, Effect.EnemyPosture);
		}

		void HitPosture(double Time, double Amount)
		{
			if (bBroken) { return; }
			Posture.SetRecoveryScale(Time, PostureRecoveryScale(GetEnemyHealth(), false));
			if (Posture.Add(Time, Amount)) { Break(Time); }
		}

		void Break(double Time)
		{
			CancelPattern();
			bBroken = true;
			BrokenUntil = Time + Config.BrokenSeconds;
			Player.OpenDeathblow(Time, BrokenUntil);
			Emit(EDuelEvent::EnemyBroken, Time);
		}

		void WinPhase(double Time)
		{
			bBroken = false;
			if (Phase >= Config.Phases)
			{
				bOver = true;
				Emit(EDuelEvent::Victory, Time);
				return;
			}
			Emit(EDuelEvent::PhaseWon, Time);
			++Phase;
			ResetEnemy();
			Player.Heal(Time, Config.HealOnPhase);
			NextPatternAt = Time + 2.6;
		}

		void StartPattern(double Now)
		{
			using F = EAttackFamily;
			// The opening teaches: a slow overhead, then something that needs a different answer.
			static const std::vector<FPattern> Lesson = {
				{101, 1, {{F::Overhead, 1.40}}}, {102, 1, {{F::Sweep, 1.20}}}, {103, 1, {{F::SlashRight, 1.10}}},
				{104, 1, {{F::SlashLeft, 1.10}}}, {106, 1, {{F::Seal, 3.00, false, F::Seal, EStrokeShape::Vee}}}, {105, 1, {{F::SlashRight, 0.95}, {F::SlashLeft, 0.70}, {F::Overhead, 0.80}}}};
			const bool bTeaching = LessonStep < int(Lesson.size()) && Phase == 1;
			const FPattern& Pattern = bTeaching ? Lesson[size_t(LessonStep++)] : Director.Choose(Phase);

			Planned.clear();
			double Contact = Now;
			for (size_t I = 0; I < Pattern.Hits.size(); ++I)
			{
				const FPatternHit& Hit = Pattern.Hits[I];
				FPlannedHit Plan;
				Plan.Id = ++LastId;
				Plan.Family = Hit.Family;
				Plan.bFeint = Hit.bFeint;
				Plan.FeintAs = Hit.FeintAs;
				Plan.Sigil = Hit.Sigil;
				Plan.StartTime = Contact;
				Contact += Hit.Lead;
				Plan.ContactTime = Contact;
				Plan.Index = int(I);
				Plan.Count = int(Pattern.Hits.size());
				Planned.push_back(Plan);
				Player.AddAttack(MakeAttack(Hit.Family, Plan.Id, Contact, Config.WindowScale, Hit.Sigil));
				Emit(EDuelEvent::AttackPlanned, Now).Hit = Plan;
			}
			// Longer strings earn a longer rest, and later phases press harder.
			const double Rest = RecoverSeconds + 0.10 * double(Pattern.Hits.size()) + (1.0 - 0.2 * Phase) * Director.Random();
			NextPatternAt = Contact + Rest;
		}

		void CancelPattern()
		{
			for (const FPlannedHit& Plan : Planned) { Player.CancelAttack(Plan.Id); }
			Planned.clear();
		}

		EEnemyStance StanceAt(double Time) const
		{
			if (bBroken) { return EEnemyStance::Broken; }
			if (Time < StunnedUntil) { return EEnemyStance::Recovering; }
			if (Planned.empty() || Time < Planned.front().StartTime) { return EEnemyStance::Guarding; }
			const double SinceLast = Time - Planned.back().ContactTime;
			if (SinceLast > RecoverSeconds) { return EEnemyStance::Guarding; }
			if (SinceLast > 0.05) { return EEnemyStance::Recovering; }
			// Only the first wind-up can be interrupted; once a string is moving it must be answered.
			return Time < Planned.front().ContactTime - 0.15 ? EEnemyStance::WindingUp : EEnemyStance::Striking;
		}

		// He keeps you in front of him whenever he is free to, and while he winds up. Once a blow is
		// on its way his feet are planted, and they stay so until he has recovered from it.
		bool CanTurn(double Time) const
		{
			switch (StanceAt(Time))
			{
			case EEnemyStance::Guarding:
				return true;
			case EEnemyStance::WindingUp:
			case EEnemyStance::Striking:
				for (size_t I = 0; I < Planned.size(); ++I)
				{
					const double Contact = Planned[I].ContactTime;
					if (Time <= Contact + TimeTolerance) { return Time < Contact - PlantSeconds && (I == 0 || Time > Planned[I - 1].ContactTime + PlantSeconds); }
				}
				return false;
			default:
				return false;
			}
		}

		void FaceThePlayer(double Now)
		{
			if (Flank != 0 && CanTurn(Now)) { Flank = 0; }
		}

		double MaxEnemyHealth() const { return Config.EnemyHealth + Config.EnemyPerPhase * (Phase - 1); }
		double MaxEnemyPosture() const { return Config.EnemyPosture + Config.EnemyPerPhase * (Phase - 1); }

		FPosture MakePosture() const
		{
			FPostureConfig C;
			C.Max = MaxEnemyPosture();
			return FPosture(C);
		}

		void ResetEnemy()
		{
			EnemyHealth = MaxEnemyHealth();
			Posture = MakePosture();
			Planned.clear();
		}

		FDuelEvent& Emit(EDuelEvent Type, double Time)
		{
			FDuelEvent Event;
			Event.Type = Type;
			Event.Time = Time;
			Event.Phase = Phase;
			Event.Flank = Flank;
			Events.push_back(Event);
			return Events.back();
		}

		static constexpr double RecoverSeconds = 0.75;
		static constexpr double PlantSeconds = 0.32; // before contact

		FDuelConfig Config;
		FPlayerCombat Player;
		FEnemyDirector Director;
		FPosture Posture;
		std::vector<FPlannedHit> Planned;
		std::vector<FDuelEvent> Events;
		double EnemyHealth = 0.0;
		double NextPatternAt = 1.6;
		double StunnedUntil = -1.0;
		double BrokenUntil = 0.0;
		long long Tick = 0;
		int Phase = 1;
		int LastId = 0;
		int LessonStep = 0;
		int Flank = 0;
		bool bBroken = false;
		bool bOver = false;
	};
}
