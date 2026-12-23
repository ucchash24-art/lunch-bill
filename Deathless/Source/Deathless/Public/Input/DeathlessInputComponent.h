#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "Logic/GestureRecognizer.h"
#include "DeathlessInputComponent.generated.h"

class APlayerController;
class UEnhancedInputComponent;
class UInputAction;
class UInputMappingContext;
struct FInputActionValue;

UENUM(BlueprintType)
enum class EDeathlessDirection : uint8 { None, Up, Down, Left, Right };

UENUM(BlueprintType)
enum class EDeathlessIntent : uint8 { Attack, GuardBegin, GuardEnd, Directional };

/** What the player asked for, whichever device it came from. Times are FPlatformTime::Seconds(). */
USTRUCT(BlueprintType)
struct DEATHLESS_API FDeathlessIntentEvent
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadOnly, Category = "Deathless|Input")
	EDeathlessIntent Intent = EDeathlessIntent::Attack;

	UPROPERTY(BlueprintReadOnly, Category = "Deathless|Input")
	EDeathlessDirection Direction = EDeathlessDirection::None;

	/** When the player began the action. */
	UPROPERTY(BlueprintReadOnly, Category = "Deathless|Input")
	double OnsetTime = 0.0;

	/** When the action became unambiguous. */
	UPROPERTY(BlueprintReadOnly, Category = "Deathless|Input")
	double RecognizedTime = 0.0;
};

DECLARE_MULTICAST_DELEGATE_OneParam(FDeathlessIntentSignature, const FDeathlessIntentEvent&);

/**
 * Turns keyboard, mouse and gamepad input into intents. Lives on the player controller.
 * It decides what was asked for, never what happens: combat owns that.
 */
UCLASS(ClassGroup = (Deathless), meta = (BlueprintSpawnableComponent))
class DEATHLESS_API UDeathlessInputComponent : public UActorComponent
{
	GENERATED_BODY()

public:
	UDeathlessInputComponent();

	/** Creates the default actions, binds them and activates the mapping context. */
	void InitializeInput(APlayerController& Controller, UEnhancedInputComponent& EnhancedInput);

	virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override;

	FDeathlessIntentSignature OnIntent;

	/** Converts mouse delta units into viewport heights, the unit swipe distance is tuned in. */
	UPROPERTY(EditAnywhere, Category = "Deathless|Input", meta = (ClampMin = "0.0001"))
	float PointerScale = 0.01f;

private:
	UInputAction* MakeAction(const TCHAR* Name, bool bAxis2D);

	void OnAttack();
	void OnGuardBegin();
	void OnGuardEnd();
	void OnDirection(EDeathlessDirection Direction);
	void OnPointerPress();
	void OnPointerRelease();
	void OnPointerMove(const FInputActionValue& Value);
	void OnStick(const FInputActionValue& Value);

	void Emit(EDeathlessIntent Intent, EDeathlessDirection Direction, double OnsetTime, double RecognizedTime);
	void EmitGesture(const Deathless::FGestureEvent& Gesture);

	UPROPERTY(Transient)
	TObjectPtr<UInputMappingContext> MappingContext;

	/** Keeps the runtime-created actions alive. */
	UPROPERTY(Transient)
	TArray<TObjectPtr<UInputAction>> Actions;

	Deathless::FPointerGestureRecognizer PointerRecognizer;
	Deathless::FStickFlickRecognizer StickRecognizer;
	FVector2D PointerPosition = FVector2D::ZeroVector;
};
