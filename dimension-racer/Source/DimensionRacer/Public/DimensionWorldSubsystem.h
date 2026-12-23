#pragma once

#include "CoreMinimal.h"
#include "DimensionTypes.h"
#include "Subsystems/WorldSubsystem.h"
#include "DimensionWorldSubsystem.generated.h"

class UDimensionMemberComponent;

DECLARE_DYNAMIC_MULTICAST_DELEGATE_TwoParams(FOnDimensionShown, ERaceDimension, Dimension, FVector, Origin);

/** Which dimension the player sees. Lighting, sound, sky and post-processing listen to OnDimensionShown. */
UCLASS()
class DIMENSIONRACER_API UDimensionWorldSubsystem : public UWorldSubsystem
{
	GENERATED_BODY()

public:
	/** Origin is where the shift began, for effects that spread out from the car. */
	void Show(ERaceDimension Dimension, const FVector& Origin);
	void Add(UDimensionMemberComponent* Member);
	void Remove(UDimensionMemberComponent* Member);

	UFUNCTION(BlueprintPure, Category = "Dimension")
	ERaceDimension GetShown() const { return Shown; }

	UPROPERTY(BlueprintAssignable, Category = "Dimension")
	FOnDimensionShown OnDimensionShown;

private:
	UPROPERTY(Transient)
	TArray<TObjectPtr<UDimensionMemberComponent>> Members;

	ERaceDimension Shown = ERaceDimension::Present;
};
