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
	enum class ECombatEvent { Defended, StrikeStarted, StrikeLanded, StrikeStopped, PostureBroken, Defeated, Stepped };

	struct FStrike
	{
		EStrikeKind Kind = EStrikeKind::Attack;
		ESwipeDirection Direction = ESwipeDirection::None;
		FDrawing Drawing;
		int Hit = 1; // which part of the drawing is landing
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
		ESwipeDirection Step = ESwipeDirection::None; // Stepped only
	};

	struct FPlayerCombatConfig
	{
		double MaxHealth = 100.0;
		double InputBuffer = 0.25;     // how long an early tap is remembered
		double SpinBuffer = 0.60;      // how long a spin is remembered
		double CounterSeconds = 0.60;  // after a perfect deflect
		double PunishSeconds = 0.50;   // after a perfect evade
		double ChainSeconds = 0.35;    // pause that ends a run of strikes
		double WhirlRest = 2.5;        // before a whirl can turn blades aside again
		int SmashTier = 4;             // a drawing this strong breaks any seal
		int SealCuts = 4;              // flicks that cut a seal apart
		double HardFlick = 7.0;        // screen short sides per second
		double LongestStroke = 2.5;    // a stroke begun during an opening still uses it
		double StepSeconds = 0.28;     // from one step to the next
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

		// A finished drawing. A line can answer an attack. Anything else breaks a seal, or strikes.
		FAttemptFeedback Draw(const FDrawing& Drawing, double Onset, double Recognized)
		{
			if (Drawing.Shape == EStrokeShape::Line)
			{
				return Answer(Drawing, Onset, Recognized);
			}
			AdvanceTo(Recognized);
			if (IsDefeated())
			{
				return {};
			}
			if (Resolver.HasSigil(Recognized))
			{
				return Resolver.RespondShape(Drawing.Shape, Recognized, Drawing.Tier >= Config.SmashTier);
			}
			Queued = FQueuedStrike{Recognized, Drawing, Onset};
			return {};
		}

		// Defends if an attack is close, otherwise strikes in that direction. A diagonal line
		// offers a second direction, used when it is the one that answers the attack.
		FAttemptFeedback Flick(ESwipeDirection Direction, double Onset, double Recognized, ESwipeDirection Alternate = ESwipeDirection::None)
		{
			FDrawing Cut = PlainCut(Direction);
			Cut.Alternate = Alternate;
			return Answer(Cut, Onset, Recognized);
		}

		// A flick as it happens: it defends, cuts at a seal, or strikes and joins the flurry.
		FAttemptFeedback Flick(const FDrawing& Cut, double Onset, double Recognized)
		{
			AdvanceTo(Recognized);
			if (!IsDefeated() && Resolver.HasSigil(Recognized))
			{
				const int Id = Resolver.NextOpenId();
				Cracks = Id == CrackedId ? Cracks + 1 : 1;
				CrackedId = Id;
				if (Cracks < Config.SealCuts) { return {EAttemptVerdict::Cracked, Id, double(Cracks)}; }
				return Resolver.BreakSigil(Recognized);
			}
			return Answer(Cut, Onset, Recognized);
		}

		// Strikes without trying to defend.
		void Attack(const FDrawing& Drawing, double Time)
		{
			AdvanceTo(Time);
			if (!IsDefeated())
			{
				Queued = FQueuedStrike{Time, Drawing, Time};
			}
		}

		// Moves the feet. It answers at once, cutting short the recovery of a cut that has landed.
		// Before the cut lands, or straight after another step, it waits its turn.
		FAttemptFeedback Step(ESwipeDirection Direction, double Onset, double Recognized)
		{
			AdvanceTo(Recognized);
			if (IsDefeated() || Direction == ESwipeDirection::None)
			{
				return {};
			}
			if (Strike && !bStrikeLanded && Resolver.HasThreat(Onset)
				&& Onset <= Strike->StartTime + StrikeTiming(Strike->Kind, Strike->Drawing).CancelUntil)
			{
				StopStrike(Recognized);
			}
			QueuedStep = FQueuedStep{Recognized, Direction, Onset};
			StepFeedback = {};
			AdvanceTo(Recognized);
			return StepFeedback;
		}

		void Tap(double Time)
		{
			AdvanceTo(Time);
			if (!IsDefeated())
			{
				Queued = FQueuedStrike{Time, FDrawing{}, Time};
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
		FAttemptFeedback Answer(const FDrawing& Drawing, double Onset, double Recognized)
		{
			AdvanceTo(Recognized);
			ESwipeDirection Direction = Drawing.Direction;
			const ESwipeDirection Alternate = Drawing.Alternate;
			if (Alternate != ESwipeDirection::None && !Resolver.Accepts(Direction) && Resolver.Accepts(Alternate))
			{
				Direction = Alternate;
			}
			if (IsDefeated())
			{
				return {};
			}
			if (Strike && !bStrikeLanded && Resolver.HasThreat(Onset)
				&& Onset <= Strike->StartTime + StrikeTiming(Strike->Kind, Strike->Drawing).CancelUntil)
			{
				StopStrike(Recognized);
			}
			const FAttemptFeedback Feedback = Resolver.Respond(Direction, Onset, Recognized);
			if (Feedback.Verdict == EAttemptVerdict::NoAttack)
			{
				Queued = FQueuedStrike{Recognized, Drawing, Onset};
			}
			return Feedback;
		}

		static constexpr double Never = std::numeric_limits<double>::infinity();

		struct FQueuedStrike
		{
			double Time;
			FDrawing Drawing;
			double Onset;
		};

		struct FQueuedStep
		{
			double Time;
			ESwipeDirection Direction;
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
				const double Next = std::min({NextStepStart(), NextStrikeStart(), NextStrikeContact(), Resolver.GetNextDecisionTime().value_or(Never)});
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
					const FStrikeTiming Timing = StrikeTiming(Strike->Kind, Strike->Drawing);
					Emit(ECombatEvent::StrikeLanded, Strike->ContactTime).Strike = *Strike;
					bStrikeLanded = Strike->Hit >= Timing.Hits;
					StrikeLandedAt = Strike->ContactTime;
					if (!bStrikeLanded)
					{
						++Strike->Hit;
						Strike->ContactTime += Timing.HitGap;
					}
				}
				else if (NextStepStart() <= Step)
				{
					StartStep(NextStepStart());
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

		double NextStepStart()
		{
			if (!QueuedStep)
			{
				return Never;
			}
			double Start = std::max({QueuedStep->Time, StepFreeAt, StrikeLandedAt});
			if (Strike && !bStrikeLanded) { return Never; } // the blade is on its way; the step follows it
			if (Strike && Strike->Drawing.Link == 5) { Start = std::max(Start, StrikeFreeAt); }
			if (Posture.IsBroken()) { Start = std::max(Start, Posture.GetBreakEnd()); }
			if (Start > QueuedStep->Time + Config.InputBuffer + TimeTolerance)
			{
				QueuedStep.reset();
				return Never;
			}
			return Start;
		}

		void StartStep(double Time)
		{
			const FQueuedStep Next = *QueuedStep;
			QueuedStep.reset();
			StepFreeAt = Time + Config.StepSeconds;
			if (Strike && StrikeFreeAt > Time)
			{
				StrikeFreeAt = Time;
				Resolver.SetBusy(Time, Time, EBusyReason::None);
			}
			StepFeedback = Resolver.Step(Next.Direction, Next.Onset, Time);
			Emit(ECombatEvent::Stepped, Time).Step = Next.Direction;
		}

		double NextStrikeStart()
		{
			// A deflect in progress plays out first; a tap during it waits to become the counter.
			if (!Queued || Resolver.GetAnswerTime())
			{
				return Never;
			}
			const double Start = std::max({Queued->Time, StrikeFreeAt, StrikeBlockedUntil});
			// A loop takes effort to draw, so its spin waits out even a finisher.
			if (Start > Queued->Time + (Queued->Drawing.HasSpin() ? Config.SpinBuffer : Config.InputBuffer) + TimeTolerance)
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
			Next.Drawing = Queued->Drawing;
			Next.Direction = Next.Drawing.Direction;
			Next.Chain = Chain > 0 && Time <= StrikeFreeAt + Config.ChainSeconds + TimeTolerance ? Chain + 1 : 1;
			Next.StartTime = Time;
			JoinFlurry(Next);
			const FStrikeTiming Timing = StrikeTiming(Next.Kind, Next.Drawing);
			Next.ContactTime = Time + Timing.Contact;

			Queued.reset();
			Strike = Next;
			bStrikeLanded = false;
			Chain = Next.Chain;
			StrikeFreeAt = Time + Timing.FreeFrom;
			Resolver.SetBusy(Time, StrikeFreeAt, EBusyReason::Attacking);
			const bool bWhirl = Next.Drawing.HasSpin() && Time >= WhirlReadyAt;
			const bool bCovers = bWhirl || Next.Drawing.Shape == EStrokeShape::Caret;
			Resolver.SetCover(Time, bCovers ? StrikeFreeAt : Time - 1.0, bWhirl);
			if (bWhirl) { WhirlReadyAt = Time + Config.WhirlRest; }
			Emit(ECombatEvent::StrikeStarted, Time).Strike = Next;
		}

		// Flicks build on each other: the fifth is a finisher, and a counter or punish lasts for
		// the whole flurry it began.
		void JoinFlurry(FStrike& Next)
		{
			FDrawing& D = Next.Drawing;
			if (D.Link == 0)
			{
				return;
			}
			static constexpr int Length = 5;
			static constexpr double Powers[Length] = {0.0, 0.1, 0.2, 0.35, 1.0};
			static constexpr int Tiers[Length] = {1, 1, 2, 3, 5};
			if (Next.Kind != EStrikeKind::Attack)
			{
				Next.Chain = 1; // a new opening starts a new flurry
			}
			D.Link = (Next.Chain - 1) % Length + 1;
			if (D.Link > 1 && Strike && Next.Kind == EStrikeKind::Attack && (Strike->Kind == EStrikeKind::Counter || Strike->Kind == EStrikeKind::Punish))
			{
				Next.Kind = Strike->Kind;
			}
			D.Power = Powers[D.Link - 1];
			D.Tier = Tiers[D.Link - 1];
			if (D.HasSpin())
			{
				D.Tier = std::max(D.Tier, 3);
				D.Power += 0.25;
			}
			else if (D.Speed >= Config.HardFlick)
			{
				D.Tier = std::min(5, D.Tier + 1);
				D.Power += 0.15;
			}
			D.Power = std::min(1.0, D.Power);
			if (Next.Kind == EStrikeKind::Deathblow)
			{
				D.Tier = 1; // one blow, at once
			}
			if (D.Direction == ESwipeDirection::None && !D.HasSpin())
			{
				D.Moves[0].Angle = Next.Chain % 2 ? -0.6 : 3.7; // a tap cuts down one way, then back up the other
			}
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
		std::optional<FQueuedStep> QueuedStep;
		FAttemptFeedback StepFeedback;
		double StepFreeAt = -Never;
		double StrikeLandedAt = -Never;
		std::optional<FOpening> Opening;
		std::optional<FOpening> Deathblow;
		int Cracks = 0;      // cuts made in the current seal
		int CrackedId = -1;
		double WhirlReadyAt = -Never;
		double StrikeFreeAt = -Never;
		double StrikeBlockedUntil = -Never;
		int Chain = 0;
		bool bStrikeLanded = false;
		bool bGuarding = false;
	};
}
