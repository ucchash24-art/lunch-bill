#pragma once

#include "Components/ActorComponent.h"
#include "CoreMinimal.h"
#include "DimensionTypes.h"
#include "DimensionMemberComponent.generated.h"

/** Add to an actor that exists in one dimension only. Actors in both need nothing. */
UCLASS(ClassGroup = "Dimension", meta = (BlueprintSpawnableComponent))
class DIMENSIONRACER_API UDimensionMemberComponent : public UActorComponent
{
	GENERATED_BODY()

public:
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Dimension")
	ERaceDimension Dimension = ERaceDimension::Present;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Dimension")
	ERaceDimensionRole Role = ERaceDimensionRole::Obstacle;

	void Present(ERaceDimension Shown);

protected:
	virtual void BeginPlay() override;
	virtual void EndPlay(const EEndPlayReason::Type Reason) override;
};
