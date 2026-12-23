#include "DimensionMemberComponent.h"

#include "Components/PrimitiveComponent.h"
#include "DimensionWorldSubsystem.h"
#include "Engine/World.h"
#include "GameFramework/Actor.h"

void UDimensionMemberComponent::BeginPlay()
{
	Super::BeginPlay();
	const ERaceDimension Elsewhere = Dimension == ERaceDimension::Present ? ERaceDimension::Echo : ERaceDimension::Present;
	GetOwner()->ForEachComponent<UPrimitiveComponent>(false, [&](UPrimitiveComponent* Body)
	{
		if (Body->GetCollisionEnabled() == ECollisionEnabled::NoCollision) { return; }
		Body->SetCollisionObjectType(DimensionCollision::Channel(Dimension, Role));
		// Traffic of one dimension never meets traffic of the other.
		Body->SetCollisionResponseToChannel(DimensionCollision::Channel(Elsewhere, ERaceDimensionRole::Obstacle), ECR_Ignore);
		Body->SetCollisionResponseToChannel(DimensionCollision::Channel(Elsewhere, ERaceDimensionRole::Surface), ECR_Ignore);
	});
	if (UDimensionWorldSubsystem* Worlds = GetWorld()->GetSubsystem<UDimensionWorldSubsystem>()) { Worlds->Add(this); }
}

void UDimensionMemberComponent::EndPlay(const EEndPlayReason::Type Reason)
{
	if (UDimensionWorldSubsystem* Worlds = GetWorld()->GetSubsystem<UDimensionWorldSubsystem>()) { Worlds->Remove(this); }
	Super::EndPlay(Reason);
}

void UDimensionMemberComponent::Present(ERaceDimension Shown)
{
	// Visibility only: collision stays on, so unseen traffic keeps driving and is where it should be on return.
	GetOwner()->SetActorHiddenInGame(Shown != Dimension);
}
