#pragma once

#include "CoreMinimal.h"
#include "Engine/EngineTypes.h"
#include "Rules/DimensionShiftRules.h"
#include "DimensionTypes.generated.h"

UENUM(BlueprintType)
enum class ERaceDimension : uint8 { Present, Echo };

/** Obstacles are ignored during the grace after a shift. Surfaces never are, or the car would fall through the road. */
UENUM(BlueprintType)
enum class ERaceDimensionRole : uint8 { Obstacle, Surface };

namespace DimensionCollision
{
	// Must match the channel names in Config/DefaultEngine.ini.
	inline constexpr ECollisionChannel PresentObstacle = ECC_GameTraceChannel1;
	inline constexpr ECollisionChannel EchoObstacle = ECC_GameTraceChannel2;
	inline constexpr ECollisionChannel PresentSurface = ECC_GameTraceChannel3;
	inline constexpr ECollisionChannel EchoSurface = ECC_GameTraceChannel4;

	inline ECollisionChannel Channel(ERaceDimension Dimension, ERaceDimensionRole Role)
	{
		const bool bEcho = Dimension == ERaceDimension::Echo;
		return Role == ERaceDimensionRole::Surface ? (bEcho ? EchoSurface : PresentSurface) : (bEcho ? EchoObstacle : PresentObstacle);
	}
}

inline ERaceDimension ToDimension(DimensionRules::EWorldSide Side) { return Side == DimensionRules::EWorldSide::Echo ? ERaceDimension::Echo : ERaceDimension::Present; }
