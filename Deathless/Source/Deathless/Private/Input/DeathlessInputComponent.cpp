#include "Input/DeathlessInputComponent.h"

#include "DeathlessLog.h"
#include "Engine/LocalPlayer.h"
#include "EnhancedInputComponent.h"
#include "EnhancedInputSubsystems.h"
#include "GameFramework/PlayerController.h"
#include "HAL/PlatformTime.h"
#include "InputAction.h"
#include "InputActionValue.h"
#include "InputCoreTypes.h"
#include "InputMappingContext.h"
#include "Misc/CoreDelegates.h"

namespace
{
	EDeathlessDirection ToDirection(Deathless::ESwipeDirection Direction)
	{
		switch (Direction)
		{
		case Deathless::ESwipeDirection::Up:    return EDeathlessDirection::Up;
		case Deathless::ESwipeDirection::Down:  return EDeathlessDirection::Down;
		case Deathless::ESwipeDirection::Left:  return EDeathlessDirection::Left;
		case Deathless::ESwipeDirection::Right: return EDeathlessDirection::Right;
		default:                                return EDeathlessDirection::None;
		}
	}
}

UDeathlessInputComponent::UDeathlessInputComponent()
{
	PrimaryComponentTick.bCanEverTick = true;
}

UInputAction* UDeathlessInputComponent::MakeAction(const TCHAR* Name, bool bAxis2D)
{
	UInputAction* Action = NewObject<UInputAction>(this, Name);
	Action->ValueType = bAxis2D ? EInputActionValueType::Axis2D : EInputActionValueType::Boolean;
	Actions.Add(Action);
	return Action;
}

void UDeathlessInputComponent::InitializeInput(APlayerController& Controller, UEnhancedInputComponent& EnhancedInput)
{
	if (MappingContext)
	{
		return;
	}

	OwningController = &Controller;

	// Built in code so the project runs before any .uasset exists. M1 replaces these with
	// IA_/IMC_ assets, which the rebinding menu needs.
	MappingContext = NewObject<UInputMappingContext>(this, TEXT("IMC_Combat"));

	UInputAction* Attack = MakeAction(TEXT("IA_Attack"), false);
	for (const FKey& Key : {EKeys::J, EKeys::Gamepad_FaceButton_Left, EKeys::Gamepad_RightShoulder})
	{
		MappingContext->MapKey(Attack, Key);
	}
	EnhancedInput.BindAction(Attack, ETriggerEvent::Started, this, &UDeathlessInputComponent::OnAttack);

	UInputAction* Guard = MakeAction(TEXT("IA_Guard"), false);
	for (const FKey& Key : {EKeys::K, EKeys::RightMouseButton, EKeys::Gamepad_LeftShoulder})
	{
		MappingContext->MapKey(Guard, Key);
	}
	EnhancedInput.BindAction(Guard, ETriggerEvent::Started, this, &UDeathlessInputComponent::OnGuardBegin);
	EnhancedInput.BindAction(Guard, ETriggerEvent::Completed, this, &UDeathlessInputComponent::OnGuardEnd);

	const auto MapDirection = [this, &EnhancedInput](const TCHAR* Name, EDeathlessDirection Direction, std::initializer_list<FKey> Keys)
	{
		UInputAction* Action = MakeAction(Name, false);
		for (const FKey& Key : Keys)
		{
			MappingContext->MapKey(Action, Key);
		}
		EnhancedInput.BindAction(Action, ETriggerEvent::Started, this, &UDeathlessInputComponent::OnDirection, Direction);
	};
	MapDirection(TEXT("IA_Up"),    EDeathlessDirection::Up,    {EKeys::W, EKeys::Up,    EKeys::Gamepad_DPad_Up});
	MapDirection(TEXT("IA_Down"),  EDeathlessDirection::Down,  {EKeys::S, EKeys::Down,  EKeys::Gamepad_DPad_Down});
	MapDirection(TEXT("IA_Left"),  EDeathlessDirection::Left,  {EKeys::A, EKeys::Left,  EKeys::Gamepad_DPad_Left});
	MapDirection(TEXT("IA_Right"), EDeathlessDirection::Right, {EKeys::D, EKeys::Right, EKeys::Gamepad_DPad_Right});

	UInputAction* PointerPress = MakeAction(TEXT("IA_PointerPress"), false);
	MappingContext->MapKey(PointerPress, EKeys::LeftMouseButton);
	EnhancedInput.BindAction(PointerPress, ETriggerEvent::Started, this, &UDeathlessInputComponent::OnPointerPress);
	EnhancedInput.BindAction(PointerPress, ETriggerEvent::Completed, this, &UDeathlessInputComponent::OnPointerRelease);

	UInputAction* PointerMove = MakeAction(TEXT("IA_PointerMove"), true);
	MappingContext->MapKey(PointerMove, EKeys::Mouse2D);
	EnhancedInput.BindAction(PointerMove, ETriggerEvent::Triggered, this, &UDeathlessInputComponent::OnPointerMove);

	UInputAction* Stick = MakeAction(TEXT("IA_Stick"), true);
	MappingContext->MapKey(Stick, EKeys::Gamepad_Right2D);
	EnhancedInput.BindAction(Stick, ETriggerEvent::Triggered, this, &UDeathlessInputComponent::OnStick);
	// Completed delivers the return to centre, which re-arms the flick.
	EnhancedInput.BindAction(Stick, ETriggerEvent::Completed, this, &UDeathlessInputComponent::OnStick);

	EnhancedInput.BindTouch(IE_Pressed, this, &UDeathlessInputComponent::OnTouchPress);
	EnhancedInput.BindTouch(IE_Repeat, this, &UDeathlessInputComponent::OnTouchMove);
	EnhancedInput.BindTouch(IE_Released, this, &UDeathlessInputComponent::OnTouchRelease);

	const ULocalPlayer* LocalPlayer = Controller.GetLocalPlayer();
	UEnhancedInputLocalPlayerSubsystem* Subsystem =
		LocalPlayer ? LocalPlayer->GetSubsystem<UEnhancedInputLocalPlayerSubsystem>() : nullptr;
	if (!Subsystem)
	{
		UE_LOG(LogDeathless, Error, TEXT("No Enhanced Input subsystem: combat input will not work."));
		return;
	}
	Subsystem->AddMappingContext(MappingContext, 0);
	UE_LOG(LogDeathless, Log, TEXT("Combat input ready with %d actions."), Actions.Num());
}

void UDeathlessInputComponent::BeginPlay()
{
	Super::BeginPlay();
	FCoreDelegates::ApplicationWillDeactivateDelegate.AddUObject(this, &UDeathlessInputComponent::OnScreenLost);
}

void UDeathlessInputComponent::EndPlay(const EEndPlayReason::Type EndPlayReason)
{
	FCoreDelegates::ApplicationWillDeactivateDelegate.RemoveAll(this);
	Super::EndPlay(EndPlayReason);
}

void UDeathlessInputComponent::TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction)
{
	Super::TickComponent(DeltaTime, TickType, ThisTickFunction);
	const double Now = FPlatformTime::Seconds();
	if (const auto Gesture = PointerRecognizer.Tick(Now))
	{
		EmitGesture(*Gesture);
	}
	EmitGestures(TouchGestures.Tick(Now));
}

void UDeathlessInputComponent::OnAttack()
{
	const double Now = FPlatformTime::Seconds();
	Emit(EDeathlessIntent::Attack, EDeathlessDirection::None, Now, Now);
}

void UDeathlessInputComponent::OnGuardBegin()
{
	const double Now = FPlatformTime::Seconds();
	Emit(EDeathlessIntent::GuardBegin, EDeathlessDirection::None, Now, Now);
}

void UDeathlessInputComponent::OnGuardEnd()
{
	const double Now = FPlatformTime::Seconds();
	Emit(EDeathlessIntent::GuardEnd, EDeathlessDirection::None, Now, Now);
}

void UDeathlessInputComponent::OnDirection(EDeathlessDirection Direction)
{
	const double Now = FPlatformTime::Seconds();
	Emit(EDeathlessIntent::Directional, Direction, Now, Now);
}

void UDeathlessInputComponent::OnPointerPress()
{
	PointerPosition = FVector2D::ZeroVector;
	PointerRecognizer.Press(FPlatformTime::Seconds(), 0.0, 0.0);
}

void UDeathlessInputComponent::OnPointerRelease()
{
	if (const auto Gesture = PointerRecognizer.Release(FPlatformTime::Seconds()))
	{
		EmitGesture(*Gesture);
	}
}

void UDeathlessInputComponent::OnPointerMove(const FInputActionValue& Value)
{
	PointerPosition += Value.Get<FVector2D>() * PointerScale;
	if (const auto Gesture = PointerRecognizer.Move(FPlatformTime::Seconds(), PointerPosition.X, PointerPosition.Y))
	{
		EmitGesture(*Gesture);
	}
}

void UDeathlessInputComponent::OnStick(const FInputActionValue& Value)
{
	const FVector2D Stick = Value.Get<FVector2D>();
	if (const auto Gesture = StickRecognizer.Update(FPlatformTime::Seconds(), Stick.X, Stick.Y))
	{
		EmitGesture(*Gesture);
	}
}

FVector2D UDeathlessInputComponent::ToViewportHeights(const FVector& Location) const
{
	int32 Width = 0;
	int32 Height = 0;
	OwningController->GetViewportSize(Width, Height);
	return Height > 0 ? FVector2D(Location.X, -Location.Y) / Height : FVector2D::ZeroVector;
}

void UDeathlessInputComponent::OnTouchPress(ETouchIndex::Type Finger, FVector Location)
{
	int32 Width = 0;
	int32 Height = 0;
	OwningController->GetViewportSize(Width, Height);
	const double Across = Width > 0 ? Location.X / Width : 0.5;
	const bool bGuardSide = (bMirrorTouch ? 1.0 - Across : Across) < TouchGuardWidth;
	const FVector2D Position = ToViewportHeights(Location);
	EmitGestures(TouchGestures.Press(Finger, FPlatformTime::Seconds(), Position.X, Position.Y, bGuardSide));
}

void UDeathlessInputComponent::OnTouchMove(ETouchIndex::Type Finger, FVector Location)
{
	const FVector2D Position = ToViewportHeights(Location);
	EmitGestures(TouchGestures.Move(Finger, FPlatformTime::Seconds(), Position.X, Position.Y));
}

void UDeathlessInputComponent::OnTouchRelease(ETouchIndex::Type Finger, FVector Location)
{
	EmitGestures(TouchGestures.Release(Finger, FPlatformTime::Seconds()));
}

void UDeathlessInputComponent::OnScreenLost()
{
	EmitGestures(TouchGestures.CancelAll(FPlatformTime::Seconds()));
}

void UDeathlessInputComponent::EmitGestures(const Deathless::FTouchGestures::FEvents& Gestures)
{
	for (const Deathless::FGestureEvent& Gesture : Gestures)
	{
		EmitGesture(Gesture);
	}
}

void UDeathlessInputComponent::EmitGesture(const Deathless::FGestureEvent& Gesture)
{
	EDeathlessIntent Intent = EDeathlessIntent::Attack;
	switch (Gesture.Kind)
	{
	case Deathless::EGestureKind::Tap:       Intent = EDeathlessIntent::Attack; break;
	case Deathless::EGestureKind::HoldBegin: Intent = EDeathlessIntent::GuardBegin; break;
	case Deathless::EGestureKind::HoldEnd:   Intent = EDeathlessIntent::GuardEnd; break;
	case Deathless::EGestureKind::Swipe:     Intent = EDeathlessIntent::Directional; break;
	}
	Emit(Intent, ToDirection(Gesture.Direction), Gesture.OnsetTime, Gesture.RecognizedTime);
}

void UDeathlessInputComponent::Emit(EDeathlessIntent Intent, EDeathlessDirection Direction, double OnsetTime, double RecognizedTime)
{
	FDeathlessIntentEvent Event;
	Event.Intent = Intent;
	Event.Direction = Direction;
	Event.OnsetTime = OnsetTime;
	Event.RecognizedTime = RecognizedTime;

	UE_LOG(LogDeathless, Verbose, TEXT("Intent %s %s, recognised in %.0f ms"),
		*UEnum::GetValueAsString(Intent), *UEnum::GetValueAsString(Direction), (RecognizedTime - OnsetTime) * 1000.0);
	OnIntent.Broadcast(Event);
}
