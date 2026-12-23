#pragma once

// A test runner small enough to need no dependency.
// TEST(Name) { EXPECT(...); }  then RUN_ALL_TESTS() once at the end of the file.

#include <cmath>
#include <cstdio>
#include <vector>

struct FTestCase { const char* Name; void (*Body)(); };
inline std::vector<FTestCase>& TestCases() { static std::vector<FTestCase> Cases; return Cases; }
inline int& TestFailures() { static int Count = 0; return Count; }
struct FTestRegistrar { FTestRegistrar(const char* Name, void (*Body)()) { TestCases().push_back({Name, Body}); } };

#define TEST(Name) \
	static void Name(); \
	static const FTestRegistrar Name##Registrar(#Name, &Name); \
	static void Name()

#define EXPECT(Condition) \
	do { if (!(Condition)) { std::printf("    line %d: %s\n", __LINE__, #Condition); ++TestFailures(); } } while (0)

inline bool Near(double A, double B, double Tolerance = 1e-6) { return std::abs(A - B) <= Tolerance; }

#define RUN_ALL_TESTS() \
	int main() \
	{ \
		int Failed = 0; \
		for (const FTestCase& Case : TestCases()) \
		{ \
			const int Before = TestFailures(); \
			Case.Body(); \
			const bool bOk = TestFailures() == Before; \
			Failed += bOk ? 0 : 1; \
			std::printf("%s %s\n", bOk ? "ok  " : "FAIL", Case.Name); \
		} \
		std::printf("%d of %d tests failed\n", Failed, int(TestCases().size())); \
		return Failed || TestCases().empty() ? 1 : 0; \
	}
