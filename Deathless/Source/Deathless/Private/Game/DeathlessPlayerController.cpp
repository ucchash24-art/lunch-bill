#include "Game/DeathlessPlayerController.h"

#include "DeathlessLog.h"
#include "Engine/Engine.h"
#include "EnhancedInputComponent.h"
#include "Input/DeathlessInputComponent.h"

ADeathlessPlayerController::ADeathlessPlayerController()
{
	CombatInput = CreateDefaultSubobject<UDeathlessInputComponent>(TEXT("CombatInput"));
}

void ADeathlessPlayerController::SetupInputComponent()
{
	Super::SetupInputComponent();

	// Runs once the local player is assigned, which the mapping context needs.
	UEnhancedInputComponent* EnhancedInput = Cast<UEnhancedInputComponent>(InputComponent);
	if (!EnhancedInput)
	{
		UE_LOG(LogDeathless, Error, TEXT("DefaultInputComponentClass is not EnhancedInputComponent; check DefaultInput.ini."));
		return;
	}
	CombatInput->InitializeInput(*this, *EnhancedInput);
	CombatInput->OnIntent.AddUObject(this, &ADeathlessPlayerController::ShowIntent);
}

void ADeathlessPlayerController::ShowIntent(const FDeathlessIntentEvent& Event)
{
	if (GEngine)
	{
		GEngine->AddOnScreenDebugMessage(INDEX_NONE, 1.5f, FColor::White, FString::Printf(TEXT("%s %s  (%.0f ms)"),
			*UEnum::GetValueAsString(Event.Intent), *UEnum::GetValueAsString(Event.Direction),
			(Event.RecognizedTime - Event.OnsetTime) * 1000.0));
	}
}
