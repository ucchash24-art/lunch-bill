#pragma once

// Engine-free. Decides how each incoming attack ends: deflected, guarded or hit.
// Times are seconds on the combat clock. Each frame, pass inputs first and call Advance last.

#include "Logic/DeflectTiming.h"
#include "Logic/GestureRecognizer.h"

#include <algorithm>
#include <cmath>
#include <vector>

namespace Deathless
{
	struct FIncomingAttack
	{
		int Id = 0;
		double ContactTime = 0.0;
		ESwipeDirection Answer = ESwipeDirection::Up; // the direction that deflects it
		bool bGuardable = true;
		double Damage = 20.0;
		double PostureDamage = 20.0;
		FTimingWindows Windows;
	};

	enum class EDefenseResult { PerfectDeflect, GoodDeflect, Guarded, Hit };
	enum class EHitReason { None, NoAnswer, TooEarly, WrongDirection, Unguardable };
	enum class EAttemptVerdict { Accepted, WrongDirection, TooEarly, TooLate, LockedOut, NoAttack };

	// Told to the player at once, so a mistake is explained when it is made.
	struct FAttemptFeedback
	{
		EAttemptVerdict Verdict = EAttemptVerdict::NoAttack;
		int AttackId = -1;
		double TimingError = 0.0;
	};

	struct FDefenseOutcome
	{
		FIncomingAttack Attack;
		EDefenseResult Result = EDefenseResult::Hit;
		EHitReason Reason = EHitReason::None;
		double Time = 0.0;        // when the blades meet or the hit lands
		double TimingError = 0.0; // deflections only
	};

	struct FDefenseConfig
	{
		double InputLatency = 0.0;    // measured display and device delay, taken off every input
		double LockoutSeconds = 0.25; // after pressing too early; restarts on every press during it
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

		// Onset is when the player acted and decides the timing; Recognized is when we knew.
		FAttemptFeedback Deflect(ESwipeDirection Direction, double Onset, double Recognized)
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
			const FTimingJudgement Judgement =
				bHasTarget ? JudgeTiming(Target->Attack.ContactTime, Acted, Target->Attack.Windows) : FTimingJudgement{};
			const bool bInWindow = Judgement.Grade == ETimingGrade::Perfect || Judgement.Grade == ETimingGrade::Good;

			if (bHasTarget && bInWindow)
			{
				const int Id = Target->Attack.Id;
				if (Direction == Target->Attack.Answer)
				{
					Target->State = EState::Answered;
					Target->Judgement = Judgement;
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
			FTimingJudgement Judgement{};
			double AnsweredAt = 0.0;
			bool bTriedTooEarly = false;
			bool bExposed = false;     // contact passed and nothing stopped it
			bool bGuardFailed = false; // a guard was up but cannot stop this attack
		};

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
			{
				// Perfect rewards reading the attack, so it only counts on the first attempt.
				const bool bPerfect = P.Judgement.Grade == ETimingGrade::Perfect && !P.bTriedTooEarly;
				Decided.push_back({P.Attack, bPerfect ? EDefenseResult::PerfectDeflect : EDefenseResult::GoodDeflect,
					EHitReason::None, std::max(Contact, P.AnsweredAt), P.Judgement.Error});
				return true;
			}
			case EState::Doomed:
				Land(P, EHitReason::WrongDirection, std::max(Contact, P.AnsweredAt));
				return true;
			case EState::Open:
				break;
			}

			if (bGuarding && P.Attack.bGuardable && !P.bExposed)
			{
				Decided.push_back({P.Attack, EDefenseResult::Guarded, EHitReason::None, Contact, 0.0});
				return true;
			}
			const bool bGuardWasUp = bGuarding && !P.bExposed;
			P.bExposed = true;
			P.bGuardFailed = P.bGuardFailed || bGuardWasUp;

			const double Deadline = Contact + P.Attack.Windows.GoodLate + Config.InputLatency;
			if (Time <= Deadline + TimeTolerance)
			{
				return false;
			}
			Land(P, P.bGuardFailed ? EHitReason::Unguardable : P.bTriedTooEarly ? EHitReason::TooEarly : EHitReason::NoAnswer, Deadline);
			return true;
		}

		void Land(const FPending& P, EHitReason Reason, double Time)
		{
			Decided.push_back({P.Attack, EDefenseResult::Hit, Reason, Time, 0.0});
			bWasHit = true;
			LastHitId = P.Attack.Id;
			LastHitContact = P.Attack.ContactTime;
		}

		FDefenseConfig Config;
		std::vector<FPending> Pending; // ordered by contact time
		std::vector<FDefenseOutcome> Decided;
		double LockedUntil = -1.0e30;
		double LastHitContact = 0.0;
		int LastHitId = -1;
		bool bWasHit = false;
		bool bGuarding = false;
	};
}
