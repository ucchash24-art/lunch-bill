#include "Rules/DimensionShiftChecks.h"
#include <cstdio>

int main()
{
	int Failed = 0, Total = 0;
	DimensionRules::RunShiftChecks([&](const char* What, bool bPassed) { ++Total; Failed += !bPassed; std::printf("%s  %s\n", bPassed ? "ok  " : "FAIL", What); });
	std::printf("%d checks, %d failed\n", Total, Failed);
	return Failed ? 1 : 0;
}
