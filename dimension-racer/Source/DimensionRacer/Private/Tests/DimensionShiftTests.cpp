#include "Misc/AutomationTest.h"
#include "Rules/DimensionShiftChecks.h"

#if WITH_DEV_AUTOMATION_TESTS

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FDimensionShiftRulesTest, "DimensionRacer.Shift.Rules",
	EAutomationTestFlags::EditorContext | EAutomationTestFlags::ProductFilter)

bool FDimensionShiftRulesTest::RunTest(const FString& Parameters)
{
	DimensionRules::RunShiftChecks([this](const char* What, bool bPassed) { TestTrue(ANSI_TO_TCHAR(What), bPassed); });
	return true;
}

#endif
