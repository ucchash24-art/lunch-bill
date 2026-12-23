#include "DimensionShiftComponent.h"

#include "CollisionQueryParams.h"
#include "CollisionShape.h"
#include "Components/PrimitiveComponent.h"
#include "DimensionWorldSubsystem.h"
#include "Engine/World.h"
#include "GameFramework/Actor.h"

DEFINE_LOG_CATEGORY_STATIC(LogDimension, Log, All);

UDimensionShiftComponent::UDimensionShiftComponent()
{
	PrimaryComponentTick.bCanEverTick = true;
	PrimaryComponentTick.TickGroup = TG_PrePhysics; // the new collision is in place before this frame's physics step
}

void UDimensionShiftComponent::BeginPlay()
{
	Super::BeginPlay();
	DimensionRules::FShiftTuning Tuning;
	Tuning.MaxEnergy = MaxEnergy;
	Tuning.EntryCost = EntryCost;
	Tuning.EchoDrain = EchoDrain;
	Tuning.PresentRegen = PresentRegen;
	Shift = DimensionRules::FDimensionShift(Tuning);

	Body = Cast<UPrimitiveComponent>(GetOwner()->GetRootComponent());
	if (!Body)
	{
		UE_LOG(LogDimension, Error, TEXT("%s: the root must be the vehicle's physics body for shifting to work"), *GetOwner()->GetName());
		SetComponentTickEnabled(false);
		return;
	}
	ApplyCollision();
}

void UDimensionShiftComponent::RequestShift()
{
	if (Body) { Handle(Shift.Request()); }
}

void UDimensionShiftComponent::TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction)
{
	Super::TickComponent(DeltaTime, TickType, ThisTickFunction);
	Handle(Shift.Tick(DeltaTime, Shift.IsGhosted() && IsInsideObstacle()));
}

void UDimensionShiftComponent::Handle(const DimensionRules::FShiftEvents& Events)
{
	if (Events.bShifted || Events.bSolid) { ApplyCollision(); }
	if (Events.bShifted)
	{
		if (UDimensionWorldSubsystem* Worlds = GetWorld()->GetSubsystem<UDimensionWorldSubsystem>()) { Worlds->Show(GetDimension(), Body->GetComponentLocation()); }
		OnShifted.Broadcast(GetDimension(), Events.bForced);
	}
	if (Events.bDenied) { OnDenied.Broadcast(); }
	if (Events.bEmbedded) { OnEmbedded.Broadcast(); }
}

void UDimensionShiftComponent::ApplyCollision()
{
	// Four responses on one body, however many obstacles the city holds.
	for (const ERaceDimension Dimension : { ERaceDimension::Present, ERaceDimension::Echo })
	{
		const bool bHere = Dimension == GetDimension();
		Body->SetCollisionResponseToChannel(DimensionCollision::Channel(Dimension, ERaceDimensionRole::Surface), bHere ? ECR_Block : ECR_Ignore);
		Body->SetCollisionResponseToChannel(DimensionCollision::Channel(Dimension, ERaceDimensionRole::Obstacle), bHere && !Shift.IsGhosted() ? ECR_Block : ECR_Ignore);
	}
}

bool UDimensionShiftComponent::IsInsideObstacle() const
{
	FCollisionQueryParams Params(SCENE_QUERY_STAT(DimensionArrival), false, GetOwner());
	const FTransform& Where = Body->GetComponentTransform();
	return GetWorld()->OverlapAnyTestByObjectType(Where.TransformPosition(BodyCentre), Where.GetRotation(),
		FCollisionObjectQueryParams(DimensionCollision::Channel(GetDimension(), ERaceDimensionRole::Obstacle)), FCollisionShape::MakeBox(BodyHalfSize), Params);
}
