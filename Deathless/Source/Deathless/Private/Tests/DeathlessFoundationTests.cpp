#include "Misc/AutomationTest.h"

#if WITH_DEV_AUTOMATION_TESTS

#include "EnhancedInputComponent.h"
#include "Game/DeathlessGameMode.h"
#include "Game/DeathlessPlayerController.h"
#include "GameFramework/InputSettings.h"
#include "GameMapsSettings.h"
#include "Logic/GestureRecognizer.h"

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FDeathlessConfigTest, "Deathless.Foundation.Config",
	EAutomationTestFlags::EditorContext | EAutomationTestFlags::ProductFilter)

bool FDeathlessConfigTest::RunTest(const FString& Parameters)
{
	const UClass* InputClass = UInputSettings::GetDefaultInputComponentClass();
	TestTrue(TEXT("input component is Enhanced Input"), InputClass && InputClass->IsChildOf<UEnhancedInputComponent>());
	TestEqual(TEXT("default game mode"), UGameMapsSettings::GetGlobalDefaultGameMode(),
		ADeathlessGameMode::StaticClass()->GetPathName());
	TestTrue(TEXT("game mode uses our controller"),
		GetDefault<ADeathlessGameMode>()->PlayerControllerClass == ADeathlessPlayerController::StaticClass());
	return true;
}

// The full gesture suite is Tests/GestureRecognizerTests.cpp. This only proves the same
// header behaves when Unreal's toolchain compiles it.
IMPLEMENT_SIMPLE_AUTOMATION_TEST(FDeathlessGestureTest, "Deathless.Foundation.Gesture",
	EAutomationTestFlags::EditorContext | EAutomationTestFlags::ProductFilter)

bool FDeathlessGestureTest::RunTest(const FString& Parameters)
{
	Deathless::FPointerGestureRecognizer Recognizer;
	Recognizer.Press(0.0, 0.0, 0.0);
	const auto Swipe = Recognizer.Move(0.03, 0.0, 0.1);
	TestTrue(TEXT("upward drag is an up swipe"),
		Swipe.has_value() && Swipe->Direction == Deathless::ESwipeDirection::Up);
	return true;
}

#endif
