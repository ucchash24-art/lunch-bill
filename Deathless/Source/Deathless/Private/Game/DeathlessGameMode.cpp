#include "Game/DeathlessGameMode.h"

#include "Game/DeathlessPlayerController.h"

ADeathlessGameMode::ADeathlessGameMode()
{
	PlayerControllerClass = ADeathlessPlayerController::StaticClass();
	// No pawn until M1 adds the player character; the stock pawn would also claim WASD.
	DefaultPawnClass = nullptr;
}
