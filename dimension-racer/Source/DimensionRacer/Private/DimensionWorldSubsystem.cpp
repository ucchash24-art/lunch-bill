#include "DimensionWorldSubsystem.h"

#include "DimensionMemberComponent.h"
#include "ProfilingDebugging/CpuProfilerTrace.h"

void UDimensionWorldSubsystem::Show(ERaceDimension Dimension, const FVector& Origin)
{
	TRACE_CPUPROFILER_EVENT_SCOPE(DimensionShow); // the number to watch for a hitch on shift
	Shown = Dimension;
	for (UDimensionMemberComponent* Member : Members) { Member->Present(Dimension); }
	OnDimensionShown.Broadcast(Dimension, Origin);
}

void UDimensionWorldSubsystem::Add(UDimensionMemberComponent* Member)
{
	Members.AddUnique(Member);
	Member->Present(Shown);
}

void UDimensionWorldSubsystem::Remove(UDimensionMemberComponent* Member)
{
	Members.RemoveSwap(Member);
}
