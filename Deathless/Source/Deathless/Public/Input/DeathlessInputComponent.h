#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "InputCoreTypes.h"
#include "Logic/GestureRecognizer.h"
#include "Logic/TouchGestures.h"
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
 * Turns touch, keyboard, mouse and gamepad input into intents. Lives on the player controller.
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

	virtual void BeginPlay() override;
	virtual void EndPlay(const EEndPlayReason::Type EndPlayReason) override;
	virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override;

	FDeathlessIntentSignature OnIntent;

	/** Converts mouse delta units into viewport heights, the unit swipe distance is tuned in. */
	UPROPERTY(EditAnywhere, Category = "Deathless|Input", meta = (ClampMin = "0.0001"))
	float PointerScale = 0.01f;

	/** Share of the screen width, from one edge, that guards the moment it is touched. */
	UPROPERTY(EditAnywhere, Category = "Deathless|Input", meta = (ClampMin = "0", ClampMax = "1"))
	float TouchGuardWidth = 0.35f;

	/** Puts the guard side on the right, for left-handed players. */
	UPROPERTY(EditAnywhere, Category = "Deathless|Input")
	bool bMirrorTouch = false;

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
	void OnTouchPress(ETouchIndex::Type Finger, FVector Location);
	void OnTouchMove(ETouchIndex::Type Finger, FVector Location);
	void OnTouchRelease(ETouchIndex::Type Finger, FVector Location);
	void OnScreenLost();

	/** Pixels to viewport heights, Y up. */
	FVector2D ToViewportHeights(const FVector& Location) const;

	void Emit(EDeathlessIntent Intent, EDeathlessDirection Direction, double OnsetTime, double RecognizedTime);
	void EmitGesture(const Deathless::FGestureEvent& Gesture);
	void EmitGestures(const Deathless::FTouchGestures::FEvents& Gestures);

	UPROPERTY(Transient)
	TObjectPtr<APlayerController> OwningController;

	UPROPERTY(Transient)
	TObjectPtr<UInputMappingContext> MappingContext;

	/** Keeps the runtime-created actions alive. */
	UPROPERTY(Transient)
	TArray<TObjectPtr<UInputAction>> Actions;

	Deathless::FPointerGestureRecognizer PointerRecognizer;
	Deathless::FStickFlickRecognizer StickRecognizer;
	Deathless::FTouchGestures TouchGestures;
	FVector2D PointerPosition = FVector2D::ZeroVector;
};
