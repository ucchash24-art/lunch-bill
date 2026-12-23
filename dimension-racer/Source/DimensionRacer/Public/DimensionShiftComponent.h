#pragma once

#include "Components/ActorComponent.h"
#include "CoreMinimal.h"
#include "DimensionTypes.h"
#include "DimensionShiftComponent.generated.h"

class UPrimitiveComponent;

DECLARE_DYNAMIC_MULTICAST_DELEGATE_TwoParams(FOnShifted, ERaceDimension, Dimension, bool, bForced);
DECLARE_DYNAMIC_MULTICAST_DELEGATE(FOnShiftSignal);

/** Gives a vehicle the power to shift. The rules live in Rules/DimensionShiftRules.h; this applies them to collision. */
UCLASS(ClassGroup = "Dimension", meta = (BlueprintSpawnableComponent))
class DIMENSIONRACER_API UDimensionShiftComponent : public UActorComponent
{
	GENERATED_BODY()

public:
	UDimensionShiftComponent();

	/** Bind the shift key or touch button to this. */
	UFUNCTION(BlueprintCallable, Category = "Dimension")
	void RequestShift();

	UFUNCTION(BlueprintPure, Category = "Dimension")
	ERaceDimension GetDimension() const { return ToDimension(Shift.GetSide()); }

	UFUNCTION(BlueprintPure, Category = "Dimension")
	float GetEnergyFraction() const { return Shift.GetEnergy() / FMath::Max(MaxEnergy, 1.f); }

	UPROPERTY(BlueprintAssignable, Category = "Dimension")
	FOnShifted OnShifted;
	UPROPERTY(BlueprintAssignable, Category = "Dimension")
	FOnShiftSignal OnDenied;
	/** Stayed inside an obstacle too long. Physics will push the car out; treat it as a crash. */
	UPROPERTY(BlueprintAssignable, Category = "Dimension")
	FOnShiftSignal OnEmbedded;

	UPROPERTY(EditDefaultsOnly, Category = "Dimension", meta = (ClampMin = "1"))
	float MaxEnergy = 100.f;
	UPROPERTY(EditDefaultsOnly, Category = "Dimension", meta = (ClampMin = "0"))
	float EntryCost = 15.f;
	UPROPERTY(EditDefaultsOnly, Category = "Dimension", meta = (ClampMin = "0"))
	float EchoDrain = 10.5f;
	UPROPERTY(EditDefaultsOnly, Category = "Dimension", meta = (ClampMin = "0"))
	float PresentRegen = 13.f;

	/** Box tested for obstacles before the car turns solid, relative to the vehicle's root, in cm. */
	UPROPERTY(EditDefaultsOnly, Category = "Dimension")
	FVector BodyCentre = FVector(0., 0., 70.);
	UPROPERTY(EditDefaultsOnly, Category = "Dimension")
	FVector BodyHalfSize = FVector(215., 92., 45.);

	virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override;

protected:
	virtual void BeginPlay() override;

private:
	void Handle(const DimensionRules::FShiftEvents& Events);
	void ApplyCollision();
	bool IsInsideObstacle() const;

	UPROPERTY(Transient)
	TObjectPtr<UPrimitiveComponent> Body;

	DimensionRules::FDimensionShift Shift;
};
