#pragma once

// Engine-free. The player's side of a fight: turns flicks, taps and guards into defences and
// strikes, and keeps health and posture. Each frame, pass inputs first and call Advance last.

#include "Logic/DefenseResolver.h"
#include "Logic/Exchange.h"
#include "Logic/Posture.h"
#include "Logic/Strike.h"

#include <algorithm>
#include <limits>
#include <optional>
#include <vector>

namespace Deathless
{
	enum class ECombatEvent { Defended, StrikeStarted, StrikeLanded, StrikeStopped, PostureBroken, Defeated };

	struct FStrike
	{
		EStrikeKind Kind = EStrikeKind::Attack;
		ESwipeDirection Direction = ESwipeDirection::None;
		EStrokeShape Shape = EStrokeShape::Line;
		int Hit = 1; // which hit of a flurry
		int Chain = 0; // position in the current run of strikes, from 1
		double StartTime = 0.0;
		double ContactTime = 0.0;
	};

	struct FCombatEvent
	{
		ECombatEvent Type = ECombatEvent::Defended;
		double Time = 0.0;
		FDefenseOutcome Defense; // Defended only
		FExchangeEffect Effect;  // Defended only; the attacker's share is for the caller to apply
		FStrike Strike;          // Strike events only
	};

	struct FPlayerCombatConfig
	{
		double MaxHealth = 100.0;
		double InputBuffer = 0.25;     // how long an early tap is remembered
		double CounterSeconds = 0.60;  // after a perfect deflect
		double PunishSeconds = 0.50;   // after a perfect evade
		double ChainSeconds = 0.35;    // pause that ends a run of strikes
		double WhirlRest = 2.5;        // before a whirl can turn blades aside again
		double LongestStroke = 1.2;    // a stroke begun during an opening still uses it
		double HitStun = 0.35;         // stops attacking, never defending
		FDefenseConfig Defense;
		FPostureConfig Posture;
		FExchangeRules Exchange;
	};

	class FPlayerCombat
	{
	public:
		explicit FPlayerCombat(const FPlayerCombatConfig& InConfig = {})
			: Config(InConfig), Resolver(InConfig.Defense), Posture(InConfig.Posture), Health(InConfig.MaxHealth) {}

		void AddAttack(const FIncomingAttack& Attack) { Resolver.AddAttack(Attack); }
		bool CancelAttack(int Id) { return Resolver.CancelAttack(Id); }

		// A finished drawing. Lines go to Flick. Other shapes break a seal, or strike.
		FAttemptFeedback Draw(EStrokeShape Shape, ESwipeDirection Direction, ESwipeDirection Alternate, double Onset, double Recognized)
		{
			AdvanceTo(Recognized);
			if (IsDefeated() || Shape == EStrokeShape::None)
			{
				return {};
			}
			if (Shape == EStrokeShape::Line)
			{
				return Flick(Direction, Onset, Recognized, Alternate);
			}
			if (Resolver.HasSigil(Recognized))
			{
				return Resolver.RespondShape(Shape, Recognized);
			}
			Queued = FQueuedStrike{Recognized, Direction, Shape, Onset};
			return {};
		}

		// Is something close enough that a line should defend at once?
		bool WantsQuickCut(double Now, double Lead) const { return Resolver.HasThreatWithin(Now, Lead) && !Resolver.HasSigil(Now); }

		// Defends if an attack is close, otherwise strikes in that direction. A diagonal line
		// offers a second direction, used when it is the one that answers the attack.
		FAttemptFeedback Flick(ESwipeDirection Direction, double Onset, double Recognized, ESwipeDirection Alternate = ESwipeDirection::None)
		{
			AdvanceTo(Recognized);
			if (Alternate != ESwipeDirection::None && !Resolver.Accepts(Direction) && Resolver.Accepts(Alternate))
			{
				Direction = Alternate;
			}
			if (IsDefeated())
			{
				return {};
			}
			if (Strike && !bStrikeLanded && Resolver.HasThreat(Onset)
				&& Onset <= Strike->StartTime + StrikeTiming(Strike->Kind, Strike->Shape).CancelUntil)
			{
				StopStrike(Recognized);
			}
			const FAttemptFeedback Feedback = Resolver.Respond(Direction, Onset, Recognized);
			if (Feedback.Verdict == EAttemptVerdict::NoAttack)
			{
				Queued = FQueuedStrike{Recognized, Direction, EStrokeShape::Line, Onset};
			}
			return Feedback;
		}

		void Tap(double Time)
		{
			AdvanceTo(Time);
			if (!IsDefeated())
			{
				Queued = FQueuedStrike{Time, ESwipeDirection::None, EStrokeShape::Line, Time};
			}
		}

		void BeginGuard(double Onset, double Recognized)
		{
			AdvanceTo(Recognized);
			Resolver.BeginGuard(Onset, Recognized);
			bGuarding = true;
			UpdateRecovery(Recognized);
		}

		void EndGuard(double Time)
		{
			AdvanceTo(Time);
			Resolver.EndGuard(Time);
			bGuarding = false;
			UpdateRecovery(Time);
		}

		// Call when the enemy's posture breaks.
		void OpenDeathblow(double Time, double Until)
		{
			AdvanceTo(Time);
			Deathblow = FOpening{EStrikeKind::Deathblow, Until};
		}

		// Returns everything that happened up to Now, in order.
		std::vector<FCombatEvent> Advance(double Now)
		{
			AdvanceTo(Now);
			std::vector<FCombatEvent> Result;
			Result.swap(Events);
			return Result;
		}

		void Heal(double Time, double Amount)
		{
			AdvanceTo(Time);
			if (!IsDefeated())
			{
				Health = std::min(Config.MaxHealth, Health + Amount);
				UpdateRecovery(Time);
			}
		}

		double GetHealth() const { return Health; }
		const FPosture& GetPosture() const { return Posture; }
		bool IsDefeated() const { return Health <= 0.0; }

	private:
		static constexpr double Never = std::numeric_limits<double>::infinity();

		struct FQueuedStrike
		{
			double Time;
			ESwipeDirection Direction;
			EStrokeShape Shape;
			double Onset;
		};

		struct FOpening
		{
			EStrikeKind Kind;
			double Until;
		};

		// Steps from one moment that matters to the next, so a slow frame plays out the same
		// as many fast ones.
		void AdvanceTo(double Now)
		{
			while (!IsDefeated())
			{
				const double Next = std::min({NextStrikeStart(), NextStrikeContact(), Resolver.GetNextDecisionTime().value_or(Never)});
				const double Step = std::min(Next, Now);
				bool bDecided = false;
				for (const FDefenseOutcome& Outcome : Resolver.Advance(Step))
				{
					ApplyOutcome(Outcome);
					bDecided = true;
					if (IsDefeated())
					{
						return;
					}
				}
				if (bDecided)
				{
					continue; // the outcome may have changed what comes next
				}
				if (NextStrikeContact() <= Step)
				{
					const FStrikeTiming Timing = StrikeTiming(Strike->Kind, Strike->Shape);
					Emit(ECombatEvent::StrikeLanded, Strike->ContactTime).Strike = *Strike;
					bStrikeLanded = Strike->Hit >= Timing.Hits;
					if (!bStrikeLanded)
					{
						++Strike->Hit;
						Strike->ContactTime += Timing.HitGap;
					}
				}
				else if (NextStrikeStart() <= Step)
				{
					StartStrike(NextStrikeStart());
				}
				else if (Next > Now)
				{
					break;
				}
			}
			Posture.Advance(Now);
		}

		double NextStrikeContact() const { return Strike && !bStrikeLanded ? Strike->ContactTime : Never; }

		double NextStrikeStart()
		{
			// A deflect in progress plays out first; a tap during it waits to become the counter.
			if (!Queued || Resolver.GetAnswerTime())
			{
				return Never;
			}
			const double Start = std::max({Queued->Time, StrikeFreeAt, StrikeBlockedUntil});
			if (Start > Queued->Time + Config.InputBuffer + TimeTolerance)
			{
				Queued.reset();
				return Never;
			}
			return Start;
		}

		void StartStrike(double Time)
		{
			FStrike Next;
			Next.Kind = TakeOpening(Time);
			Next.Direction = Queued->Direction;
			Next.Shape = Queued->Shape;
			Next.Chain = Chain > 0 && Time <= StrikeFreeAt + Config.ChainSeconds + TimeTolerance ? Chain + 1 : 1;
			Next.StartTime = Time;
			const FStrikeTiming Timing = StrikeTiming(Next.Kind, Next.Shape);
			Next.ContactTime = Time + Timing.Contact;

			Queued.reset();
			Strike = Next;
			bStrikeLanded = false;
			Chain = Next.Chain;
			StrikeFreeAt = Time + Timing.FreeFrom;
			Resolver.SetBusy(Time, StrikeFreeAt, EBusyReason::Attacking);
			const bool bWhirl = Next.Shape == EStrokeShape::Circle && Time >= WhirlReadyAt;
			const bool bCovers = bWhirl || Next.Shape == EStrokeShape::Caret;
			Resolver.SetCover(Time, bCovers ? StrikeFreeAt : Time - 1.0, bWhirl);
			if (bWhirl) { WhirlReadyAt = Time + Config.WhirlRest; }
			Emit(ECombatEvent::StrikeStarted, Time).Strike = Next;
		}

		// The best strike available right now. Using an opening spends it.
		EStrikeKind TakeOpening(double Time)
		{
			for (std::optional<FOpening>* Slot : {&Deathblow, &Opening})
			{
				// Judged on when the stroke began, so a longer drawing is not punished for its length.
				const double Began = std::max(Queued->Onset, Queued->Time - Config.LongestStroke);
				if (*Slot && std::min(Began, Time) <= (*Slot)->Until + TimeTolerance)
				{
					const EStrikeKind Kind = (*Slot)->Kind;
					Slot->reset();
					return Kind;
				}
			}
			return EStrikeKind::Attack;
		}

		void StopStrike(double Time)
		{
			if (Strike && !bStrikeLanded)
			{
				Emit(ECombatEvent::StrikeStopped, Time).Strike = *Strike;
			}
			Strike.reset();
			StrikeFreeAt = std::min(StrikeFreeAt, Time);
			Resolver.SetBusy(Time, Time, EBusyReason::None);
		}

		void ApplyOutcome(const FDefenseOutcome& Outcome)
		{
			const double Time = Outcome.Time;
			const FExchangeEffect Effect = ComputeEffect(Outcome, Config.Exchange);
			FCombatEvent& Event = Emit(ECombatEvent::Defended, Time);
			Event.Defense = Outcome;
			Event.Effect = Effect;

			StrikeBlockedUntil = std::max(StrikeBlockedUntil, Time);
			if (Effect.bOpensCounter)
			{
				Opening = FOpening{EStrikeKind::Counter, Time + Config.CounterSeconds};
			}
			else if (Effect.bOpensPunish)
			{
				Opening = FOpening{EStrikeKind::Punish, Time + Config.PunishSeconds};
			}

			const bool bWasBroken = IsBrokenAt(Time);
			if (Outcome.Result == EDefenseResult::Hit)
			{
				Health = std::max(0.0, Health - Effect.Damage);
				if (!bWasBroken)
				{
					StopStrike(Time);
				}
				Opening.reset();
				Queued.reset();
				Chain = 0;
				StrikeBlockedUntil = std::max(StrikeBlockedUntil, Time + Config.HitStun);
			}
			if (Posture.Add(Time, Effect.DefenderPosture, Effect.bCanBreakDefender))
			{
				StopStrike(Time);
				Queued.reset();
				Opening.reset();
				StrikeBlockedUntil = Posture.GetBreakEnd();
				Resolver.SetBusy(Time, Posture.GetBreakEnd(), EBusyReason::PostureBroken);
				Emit(ECombatEvent::PostureBroken, Time);
			}
			UpdateRecovery(Time);
			if (IsDefeated())
			{
				Emit(ECombatEvent::Defeated, Time);
			}
		}

		bool IsBrokenAt(double Time)
		{
			Posture.Advance(Time);
			return Posture.IsBroken();
		}

		void UpdateRecovery(double Time)
		{
			Posture.SetRecoveryScale(Time, PostureRecoveryScale(Health / Config.MaxHealth, bGuarding));
		}

		FCombatEvent& Emit(ECombatEvent Type, double Time)
		{
			FCombatEvent Event;
			Event.Type = Type;
			Event.Time = Time;
			Events.push_back(Event);
			return Events.back();
		}

		FPlayerCombatConfig Config;
		FDefenseResolver Resolver;
		FPosture Posture;
		double Health;
		std::vector<FCombatEvent> Events;
		std::optional<FStrike> Strike;
		std::optional<FQueuedStrike> Queued;
		std::optional<FOpening> Opening;
		std::optional<FOpening> Deathblow;
		double WhirlReadyAt = -Never;
		double StrikeFreeAt = -Never;
		double StrikeBlockedUntil = -Never;
		int Chain = 0;
		bool bStrikeLanded = false;
		bool bGuarding = false;
	};
}
