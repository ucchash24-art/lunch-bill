#pragma once

// The rules of dimension shifting, in plain C++ with no engine types.
// Unreal and Tests/run.sh compile this same file, so there is one implementation.
// Times are seconds of game time.

namespace DimensionRules
{
	enum class EWorldSide : unsigned char { Present, Echo };
	constexpr EWorldSide Other(EWorldSide Side) { return Side == EWorldSide::Present ? EWorldSide::Echo : EWorldSide::Present; }

	struct FShiftTuning
	{
		float MaxEnergy = 100.f;
		float EntryCost = 15.f;      // paid on entering the Echo; coming home is free
		float EchoDrain = 10.5f;     // per second
		float PresentRegen = 13.f;   // per second
		float Cooldown = 0.22f;
		float InputBuffer = 0.12f;   // a press this early is honoured when the cooldown ends
		float Grace = 0.35f;         // obstacles cannot be touched for this long after a shift
		float MaxEmbedded = 1.f;     // longest the grace is extended while still inside something
	};

	/** What happened during one call. Several can be true at once. */
	struct FShiftEvents
	{
		bool bShifted = false;
		bool bForced = false;    // energy ran out
		bool bDenied = false;    // pressed, but not enough energy
		bool bSolid = false;     // grace ended this step
		bool bEmbedded = false;  // became solid while still inside an obstacle: treat as a crash
	};

	class FDimensionShift
	{
	public:
		explicit FDimensionShift(const FShiftTuning& InTuning = {}) : Tuning(InTuning), Energy(InTuning.MaxEnergy) {}

		EWorldSide GetSide() const { return Side; }
		float GetEnergy() const { return Energy; }
		/** While ghosted the car ignores obstacles, never road surfaces. */
		bool IsGhosted() const { return bGhosted; }

		/** The player pressed shift. Takes effect inside this call whenever it is allowed. */
		FShiftEvents Request()
		{
			FShiftEvents Out;
			if (CooldownLeft > 0.f) { BufferLeft = Tuning.InputBuffer; return Out; }
			TryShift(Out);
			return Out;
		}

		/** bInsideObstacle: the car's body currently overlaps an obstacle of the side it is on. */
		FShiftEvents Tick(float Dt, bool bInsideObstacle)
		{
			FShiftEvents Out;
			if (Dt <= 0.f) { return Out; }

			if (bGhosted)
			{
				GhostTime += Dt;
				const bool bExpired = GhostTime >= Tuning.Grace + Tuning.MaxEmbedded;
				if (GhostTime >= Tuning.Grace && (!bInsideObstacle || bExpired))
				{
					bGhosted = false;
					Out.bSolid = true;
					Out.bEmbedded = bInsideObstacle;
				}
			}

			if (Side == EWorldSide::Echo)
			{
				Energy -= Tuning.EchoDrain * Dt;
				if (Energy <= 0.f)
				{
					Energy = 0.f;
					BufferLeft = 0.f; // a stale press must not fight the forced return
					Commit(Out);
					Out.bForced = true;
				}
			}
			else
			{
				Energy += Tuning.PresentRegen * Dt;
				if (Energy > Tuning.MaxEnergy) { Energy = Tuning.MaxEnergy; }
			}

			if (!Out.bShifted)
			{
				const bool bWaiting = BufferLeft > 0.f;
				// Compare before ageing the press, so one long frame cannot swallow it.
				const bool bReadyInTime = CooldownLeft <= BufferLeft;
				CooldownLeft = CooldownLeft > Dt ? CooldownLeft - Dt : 0.f;
				BufferLeft = BufferLeft > Dt ? BufferLeft - Dt : 0.f;
				if (bWaiting && bReadyInTime && CooldownLeft <= 0.f) { BufferLeft = 0.f; TryShift(Out); }
			}
			return Out;
		}

	private:
		void TryShift(FShiftEvents& Out)
		{
			if (Side == EWorldSide::Present)
			{
				if (Energy < Tuning.EntryCost) { Out.bDenied = true; return; }
				Energy -= Tuning.EntryCost;
			}
			Commit(Out);
		}

		void Commit(FShiftEvents& Out)
		{
			Side = Other(Side);
			CooldownLeft = Tuning.Cooldown;
			bGhosted = true;
			GhostTime = 0.f;
			Out.bShifted = true;
			Out.bSolid = Out.bEmbedded = false; // the new grace supersedes the old one
		}

		FShiftTuning Tuning;
		EWorldSide Side = EWorldSide::Present;
		float Energy;
		float CooldownLeft = 0.f;
		float BufferLeft = 0.f;
		float GhostTime = 0.f;
		bool bGhosted = false;
	};
}
