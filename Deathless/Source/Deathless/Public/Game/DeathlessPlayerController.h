#pragma once

#include "CoreMinimal.h"
#include "GameFramework/PlayerController.h"
#include "DeathlessPlayerController.generated.h"

class UDeathlessInputComponent;
struct FDeathlessIntentEvent;

UCLASS()
class DEATHLESS_API ADeathlessPlayerController : public APlayerController
{
	GENERATED_BODY()

public:
	ADeathlessPlayerController();

protected:
	virtual void SetupInputComponent() override;

private:
	/** M0 only: prints intents so every device can be checked before combat exists. */
	void ShowIntent(const FDeathlessIntentEvent& Event);

	UPROPERTY(VisibleAnywhere, Category = "Deathless")
	TObjectPtr<UDeathlessInputComponent> CombatInput;
};
