#pragma once

// Engine-free. Decides how each incoming attack ends: deflected, evaded, guarded or hit.
// Times are seconds on the combat clock. Each frame, pass inputs first and call Advance last.

#include "Logic/DeflectTiming.h"
#include "Logic/StrokeInput.h"

#include <algorithm>
#include <cmath>
#include <optional>
#include <vector>

namespace Deathless
{
	constexpr unsigned DirectionBit(ESwipeDirection Direction) { return 1u << static_cast<unsigned>(Direction); }

	struct FIncomingAttack
	{
		int Id = 0;
		double ContactTime = 0.0;
		ESwipeDirection Answer = ESwipeDirection::Up; // the direction that deflects it
		unsigned EvadeDirections = 0;                 // DirectionBit values that avoid it
		unsigned StepDirections = 0;                  // avoid it with the feet only
		unsigned AlsoDeflects = 0;                    // diagonal attacks accept a second direction
		EStrokeShape Sigil = EStrokeShape::None;      // if set, only drawing this shape stops it
		bool bGuardable = true;
		double Damage = 20.0;
		double PostureDamage = 20.0;
		FTimingWindows Windows;
		double EvadeEarly = 0.220;      // no late side: once the blade lands, stepping away is too late
		double PerfectEvadeEarly = 0.120;
	};

	enum class EDefenseResult { PerfectDeflect, GoodDeflect, PerfectEvade, Evaded, Guarded, Hit };
	enum class EHitReason { None, NoAnswer, TooEarly, TooLate, WrongDirection, Unguardable, Busy };

	// Why the player could not defend.
	enum class EBusyReason { None, Attacking, Evading, PostureBroken };
	enum class EAttemptVerdict { Accepted, WrongDirection, TooEarly, TooLate, LockedOut, Busy, NoAttack, WrongShape, Cracked };

	// Told to the player at once, so a mistake is explained when it is made.
	struct FAttemptFeedback
	{
		EAttemptVerdict Verdict = EAttemptVerdict::NoAttack;
		int AttackId = -1;
		double TimingError = 0.0;
		EBusyReason Busy = EBusyReason::None;
	};

	struct FDefenseOutcome
	{
		FIncomingAttack Attack;
		EDefenseResult Result = EDefenseResult::Hit;
		EHitReason Reason = EHitReason::None;
		double Time = 0.0;        // when the blades meet or the hit lands
		double TimingError = 0.0; // deflects and evades only
		EBusyReason Busy = EBusyReason::None;
	};

	struct FDefenseConfig
	{
		double InputLatency = 0.0;    // measured display and device delay, taken off every input
		double LockoutSeconds = 0.25; // after pressing too early; restarts on every press during it
		double EvadeRecovery = 0.28;  // after contact, while the feet land
		bool bAnyDirection = false;   // a timed flick the wrong way still deflects, but never perfectly
		bool bFeetApart = false;      // sideways flicks never move the feet; only Step does
		double SigilLead = 1.80;      // how early a seal can be answered
		double MissRelevance = 0.40;  // further than this from any contact is not a missed deflect
	};

	class FDefenseResolver
	{
	public:
		explicit FDefenseResolver(const FDefenseConfig& InConfig = {}) : Config(InConfig) {}

		// Call when the attacker commits, at wind-up.
		void AddAttack(const FIncomingAttack& Attack)
		{
			const auto Position = std::upper_bound(Pending.begin(), Pending.end(), Attack.ContactTime,
				[](double Contact, const FPending& Other) { return Contact < Other.Attack.ContactTime; });
			Pending.insert(Position, FPending{Attack});
		}

		// For an interrupted attacker. Returns false if the attack is already decided.
		bool CancelAttack(int Id)
		{
			return std::erase_if(Pending, [Id](const FPending& P) { return P.Attack.Id == Id; }) > 0;
		}

		// Would this direction deflect or evade the next open attack?
		bool Accepts(ESwipeDirection Direction) const
		{
			const FPending* P = NextOpen();
			return P && P->Attack.Sigil == EStrokeShape::None
				&& (Direction == P->Attack.Answer || ((P->Attack.AlsoDeflects | FlickEvades(P->Attack)) & DirectionBit(Direction)));
		}

		// Is he painting a seal that must be answered with a shape?
		bool HasSigil(double Now) const
		{
			const FPending* P = NextOpen();
			return P && P->Attack.Sigil != EStrokeShape::None && P->Attack.ContactTime - Now <= Config.SigilLead;
		}

		// Drawing takes time, so a seal can be broken at any moment before it lands. A wrong
		// shape costs only the time spent drawing it.
		FAttemptFeedback RespondShape(EStrokeShape Shape, double Recognized, bool bOverpowers = false)
		{
			Settle(Recognized);
			if (!HasSigil(Recognized))
			{
				return {};
			}
			FPending& P = *std::find_if(Pending.begin(), Pending.end(), [](const FPending& Q) { return Q.State == EState::Open; });
			if (const EBusyReason Reason = BusyAt(P.Attack.ContactTime); Reason != EBusyReason::None)
			{
				return {EAttemptVerdict::Busy, P.Attack.Id, 0.0, Reason};
			}
			if (Shape != P.Attack.Sigil && !bOverpowers)
			{
				return {EAttemptVerdict::WrongShape, P.Attack.Id};
			}
			P.State = EState::Answered;
			P.Answer = Shape == P.Attack.Sigil ? EDefenseResult::PerfectDeflect : EDefenseResult::GoodDeflect;
			P.AnsweredAt = Recognized;
			return {EAttemptVerdict::Accepted, P.Attack.Id};
		}

		// A flurry has cut the seal apart.
		FAttemptFeedback BreakSigil(double Recognized)
		{
			const FPending* P = NextOpen();
			return P ? RespondShape(P->Attack.Sigil, Recognized) : FAttemptFeedback{};
		}
		int NextOpenId() const
		{
			const FPending* P = NextOpen();
			return P ? P->Attack.Id : -1;
		}

		// During a whirl every blade is turned aside; during a leap low attacks pass beneath.
		void SetCover(double From, double Until, bool bWhirl)
		{
			CoverFrom = From;
			CoverUntil = Until;
			bCoverWhirl = bWhirl;
		}

		// Onset is when the player acted and decides the timing; Recognized is when we knew.
		FAttemptFeedback Respond(ESwipeDirection Direction, double Onset, double Recognized)
		{
			Settle(Recognized);
			if (Onset < LockedUntil)
			{
				// Mashing keeps the lockout alive, so only stopping to look gets you out of it.
				LockedUntil = Onset + Config.LockoutSeconds;
				return {EAttemptVerdict::LockedOut};
			}

			const double Acted = Onset - Config.InputLatency;
			const auto Target = std::find_if(Pending.begin(), Pending.end(), [](const FPending& P) { return P.State == EState::Open; });
			const bool bHasTarget = Target != Pending.end();
			if (bHasTarget && Target->Attack.Sigil != EStrokeShape::None && Target->Attack.ContactTime - Acted <= Config.SigilLead)
			{
				return {EAttemptVerdict::WrongShape, Target->Attack.Id};
			}
			if (bHasTarget && Target->Attack.ContactTime - Acted <= Config.MissRelevance)
			{
				if (const EBusyReason Reason = BusyAt(Target->Attack.ContactTime); Reason != EBusyReason::None)
				{
					return {EAttemptVerdict::Busy, Target->Attack.Id, Acted - Target->Attack.ContactTime, Reason};
				}
				const bool bTooLateToStep = Config.bAnyDirection && Target->Attack.bGuardable && Acted > Target->Attack.ContactTime + TimeTolerance;
				if (!bTooLateToStep && (FlickEvades(Target->Attack) & DirectionBit(Direction)))
				{
					return Evade(*Target, Acted, Onset, Recognized);
				}
			}
			const FTimingJudgement Judgement =
				bHasTarget ? JudgeTiming(Target->Attack.ContactTime, Acted, Target->Attack.Windows) : FTimingJudgement{};
			const bool bInWindow = Judgement.Grade == ETimingGrade::Perfect || Judgement.Grade == ETimingGrade::Good;

			if (bHasTarget && bInWindow)
			{
				const int Id = Target->Attack.Id;
				if (Direction == Target->Attack.Answer || (Target->Attack.AlsoDeflects & DirectionBit(Direction)))
				{
					Target->State = EState::Answered;
					// Perfect rewards reading the attack, so it only counts on the first attempt.
					Target->Answer = Judgement.Grade == ETimingGrade::Perfect && !Target->bTriedTooEarly
						? EDefenseResult::PerfectDeflect : EDefenseResult::GoodDeflect;
					Target->TimingError = Judgement.Error;
					Target->AnsweredAt = Recognized;
					return {EAttemptVerdict::Accepted, Id, Judgement.Error};
				}
				// Forgiving a wrong way must not forgive guessing: it has to be the first try, and well timed.
				if (Config.bAnyDirection && Target->Attack.bGuardable && !Target->bTriedTooEarly && Judgement.Grade == ETimingGrade::Perfect)
				{
					Target->State = EState::Answered;
					Target->Answer = EDefenseResult::GoodDeflect;
					Target->TimingError = Judgement.Error;
					Target->AnsweredAt = Recognized;
					return {EAttemptVerdict::Accepted, Id, Judgement.Error};
				}
				Target->State = EState::Doomed;
				Target->AnsweredAt = Recognized;
				return {EAttemptVerdict::WrongDirection, Id, Judgement.Error};
			}

			// Outside every window: explain it against whichever contact is nearer.
			const double Early = bHasTarget ? std::abs(Judgement.Error) : Config.MissRelevance + 1.0;
			const double Late = bWasHit ? Acted - LastHitContact : Config.MissRelevance + 1.0;
			if (Late <= Early && Late <= Config.MissRelevance)
			{
				return {EAttemptVerdict::TooLate, LastHitId, Late};
			}
			if (Early <= Config.MissRelevance)
			{
				// Only this mistake locks: a late or wrong answer has already cost a hit.
				LockedUntil = Onset + Config.LockoutSeconds;
				Target->bTriedTooEarly = true;
				return {EAttemptVerdict::TooEarly, Target->Attack.Id, Judgement.Error};
			}
			// Nothing near: an attack or evade, not a failed deflect, so no lockout.
			return {EAttemptVerdict::NoAttack};
		}

		// The feet alone. A step the wrong way, or too late, decides nothing: the sword may still save it.
		FAttemptFeedback Step(ESwipeDirection Direction, double Onset, double Recognized)
		{
			Settle(Recognized);
			const auto Target = std::find_if(Pending.begin(), Pending.end(), [](const FPending& P) { return P.State == EState::Open; });
			const double Acted = Onset - Config.InputLatency;
			if (Target == Pending.end() || Target->Attack.Sigil != EStrokeShape::None || Target->Attack.ContactTime - Acted > Config.MissRelevance)
			{
				return {};
			}
			const int Id = Target->Attack.Id;
			const double Error = Acted - Target->Attack.ContactTime;
			if (Error > TimeTolerance)
			{
				return {EAttemptVerdict::TooLate, Id, Error};
			}
			if (Onset < LockedUntil)
			{
				LockedUntil = Onset + Config.LockoutSeconds;
				return {EAttemptVerdict::LockedOut, Id, Error};
			}
			if (const EBusyReason Reason = BusyAt(Target->Attack.ContactTime); Reason != EBusyReason::None)
			{
				return {EAttemptVerdict::Busy, Id, Error, Reason};
			}
			if (!((Target->Attack.EvadeDirections | Target->Attack.StepDirections) & DirectionBit(Direction)))
			{
				Target->bWrongStep = true;
				return {EAttemptVerdict::WrongDirection, Id, Error};
			}
			return Evade(*Target, Acted, Onset, Recognized);
		}

		void BeginGuard(double Onset, double Recognized)
		{
			Settle(Recognized);
			bGuarding = true;
			// A hold is recognised late. If it began before contact, the guard was up in time.
			for (auto It = Pending.begin(); It != Pending.end();)
			{
				const FPending& P = *It;
				const bool bSaved = P.State == EState::Open && P.bExposed && P.Attack.bGuardable
					&& Onset - Config.InputLatency <= P.Attack.ContactTime;
				if (bSaved)
				{
					Decided.push_back({P.Attack, EDefenseResult::Guarded, EHitReason::None, Recognized, 0.0});
				}
				It = bSaved ? Pending.erase(It) : It + 1;
			}
		}

		void EndGuard(double Time)
		{
			Settle(Time);
			bGuarding = false;
		}

		// Until this time the sword is not free: attacks landing sooner cannot be answered.
		void SetBusy(double Time, double Until, EBusyReason Reason)
		{
			Settle(Time);
			ActionBusyUntil = Until;
			ActionBusyReason = Reason;
		}

		// When an accepted answer will play out, if one is waiting for its contact.
		std::optional<double> GetAnswerTime() const
		{
			std::optional<double> Earliest;
			for (const FPending& P : Pending)
			{
				if (P.State == EState::Answered)
				{
					const double Time = std::max(P.Attack.ContactTime, P.AnsweredAt);
					Earliest = Earliest ? std::min(*Earliest, Time) : Time;
				}
			}
			return Earliest;
		}

		// The next moment anything here can change without new input. A caller whose reactions
		// affect later attacks must stop at each one instead of advancing past several.
		std::optional<double> GetNextDecisionTime() const
		{
			std::optional<double> Earliest;
			for (const FPending& P : Pending)
			{
				double Time = P.Attack.ContactTime;
				if (P.State != EState::Open)
				{
					Time = std::max(Time, P.AnsweredAt);
				}
				else if (P.bExposed)
				{
					Time = GetDeadline(P) + 2.0 * TimeTolerance; // an answer exactly on the deadline still counts
				}
				Earliest = Earliest ? std::min(*Earliest, Time) : Time;
			}
			return Earliest;
		}

		// Is an unanswered attack close enough that a flick means defence?
		bool HasThreat(double Now) const { return HasThreatWithin(Now, Config.MissRelevance); }
		bool HasThreatWithin(double Now, double Lead) const
		{
			return std::any_of(Pending.begin(), Pending.end(), [Now, Lead](const FPending& P)
				{ return P.State == EState::Open && P.Attack.ContactTime - Now <= Lead; });
		}

		// True between contact and the end of the late window while the result is still open.
		// Presentation covers this gap; it must not show damage yet.
		bool IsHitPending(double Now) const
		{
			return std::any_of(Pending.begin(), Pending.end(),
				[Now](const FPending& P) { return P.State == EState::Open && P.Attack.ContactTime <= Now; });
		}

		// Returns everything decided up to Now, in the order it happened.
		std::vector<FDefenseOutcome> Advance(double Now)
		{
			Settle(Now);
			std::vector<FDefenseOutcome> Result;
			Result.swap(Decided);
			std::stable_sort(Result.begin(), Result.end(),
				[](const FDefenseOutcome& A, const FDefenseOutcome& B) { return A.Time < B.Time; });
			return Result;
		}

	private:
		enum class EState { Open, Answered, Doomed };

		struct FPending
		{
			FIncomingAttack Attack;
			EState State = EState::Open;
			EDefenseResult Answer = EDefenseResult::Hit;    // when Answered
			EHitReason Mistake = EHitReason::WrongDirection; // when Doomed
			double TimingError = 0.0;
			double AnsweredAt = 0.0;
			bool bTriedTooEarly = false;
			bool bWrongStep = false;
			bool bExposed = false;     // contact passed and nothing stopped it
			bool bGuardFailed = false; // a guard was up but cannot stop this attack
		};

		unsigned FlickEvades(const FIncomingAttack& Attack) const
		{
			return Attack.EvadeDirections & ~(Config.bFeetApart ? DirectionBit(ESwipeDirection::Left) | DirectionBit(ESwipeDirection::Right) : 0u);
		}

		const FPending* NextOpen() const
		{
			const auto It = std::find_if(Pending.begin(), Pending.end(), [](const FPending& P) { return P.State == EState::Open; });
			return It == Pending.end() ? nullptr : &*It;
		}

		double GetDeadline(const FPending& P) const
		{
			return P.Attack.ContactTime + P.Attack.Windows.GoodLate + Config.InputLatency;
		}

		EBusyReason BusyAt(double Time) const
		{
			if (Time < ActionBusyUntil)
			{
				return ActionBusyReason;
			}
			return Time < EvadeBusyUntil ? EBusyReason::Evading : EBusyReason::None;
		}

		FAttemptFeedback Evade(FPending& P, double Acted, double Onset, double Recognized)
		{
			const int Id = P.Attack.Id;
			const double Error = Acted - P.Attack.ContactTime;
			if (Error < -P.Attack.EvadeEarly - TimeTolerance)
			{
				LockedUntil = Onset + Config.LockoutSeconds;
				P.bTriedTooEarly = true;
				return {EAttemptVerdict::TooEarly, Id, Error};
			}
			P.AnsweredAt = Recognized;
			P.TimingError = Error;
			if (Error > TimeTolerance || P.bTriedTooEarly)
			{
				P.State = EState::Doomed;
				P.Mistake = P.bTriedTooEarly ? EHitReason::TooEarly : EHitReason::TooLate;
				return {P.bTriedTooEarly ? EAttemptVerdict::TooEarly : EAttemptVerdict::TooLate, Id, Error};
			}
			P.State = EState::Answered;
			P.Answer = Error >= -P.Attack.PerfectEvadeEarly - TimeTolerance ? EDefenseResult::PerfectEvade : EDefenseResult::Evaded;
			EvadeBusyUntil = P.Attack.ContactTime + Config.EvadeRecovery;
			return {EAttemptVerdict::Accepted, Id, Error};
		}

		// Decides every attack whose result is certain by Time. Runs before each input so that
		// the result depends on when things happened, not on when the game updated.
		void Settle(double Time)
		{
			for (auto It = Pending.begin(); It != Pending.end();)
			{
				It = TrySettle(*It, Time) ? Pending.erase(It) : It + 1;
			}
		}

		// Returns true once the attack is decided.
		bool TrySettle(FPending& P, double Time)
		{
			const double Contact = P.Attack.ContactTime;
			if (Time < Contact)
			{
				return false;
			}
			switch (P.State)
			{
			case EState::Answered:
				Decided.push_back({P.Attack, P.Answer, EHitReason::None, std::max(Contact, P.AnsweredAt), P.TimingError});
				return true;
			case EState::Doomed:
				Land(P, P.Mistake, std::max(Contact, P.AnsweredAt));
				return true;
			case EState::Open:
				break;
			}

			if (const EBusyReason Reason = BusyAt(Contact); Reason != EBusyReason::None && !P.bExposed)
			{
				if (Reason == EBusyReason::Attacking && Contact >= CoverFrom && Contact <= CoverUntil + TimeTolerance)
				{
					const bool bPassesBelow = P.Attack.EvadeDirections & DirectionBit(ESwipeDirection::Up);
					if (bCoverWhirl ? P.Attack.Sigil == EStrokeShape::None : bPassesBelow)
					{
						Decided.push_back({P.Attack, bCoverWhirl ? EDefenseResult::GoodDeflect : EDefenseResult::Evaded, EHitReason::None, Contact, 0.0});
						return true;
					}
				}
				Land(P, EHitReason::Busy, Contact, Reason); // nothing the player presses now could help
				return true;
			}
			if (bGuarding && P.Attack.bGuardable && !P.bExposed)
			{
				Decided.push_back({P.Attack, EDefenseResult::Guarded, EHitReason::None, Contact, 0.0});
				return true;
			}
			const bool bGuardWasUp = bGuarding && !P.bExposed;
			P.bExposed = true;
			P.bGuardFailed = P.bGuardFailed || bGuardWasUp;

			const double Deadline = GetDeadline(P);
			if (Time <= Deadline + TimeTolerance)
			{
				return false;
			}
			Land(P, P.bGuardFailed ? EHitReason::Unguardable : P.bTriedTooEarly ? EHitReason::TooEarly : P.bWrongStep ? EHitReason::WrongDirection : EHitReason::NoAnswer, Deadline);
			return true;
		}

		void Land(const FPending& P, EHitReason Reason, double Time, EBusyReason Busy = EBusyReason::None)
		{
			Decided.push_back({P.Attack, EDefenseResult::Hit, Reason, Time, 0.0, Busy});
			bWasHit = true;
			LastHitId = P.Attack.Id;
			LastHitContact = P.Attack.ContactTime;
		}

		FDefenseConfig Config;
		std::vector<FPending> Pending; // ordered by contact time
		std::vector<FDefenseOutcome> Decided;
		double LockedUntil = -1.0e30;
		double ActionBusyUntil = -1.0e30;
		double EvadeBusyUntil = -1.0e30;
		EBusyReason ActionBusyReason = EBusyReason::None;
		double CoverFrom = 0.0;
		double CoverUntil = -1.0e30;
		bool bCoverWhirl = false;
		double LastHitContact = 0.0;
		int LastHitId = -1;
		bool bWasHit = false;
		bool bGuarding = false;
	};
}
