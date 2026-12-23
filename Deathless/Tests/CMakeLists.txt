# Builds the engine-free rules in Public/Logic without Unreal.
cmake_minimum_required(VERSION 3.20)
project(DeathlessLogicTests CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
enable_testing()

foreach(Suite GestureRecognizer TouchGestures DeflectTiming Posture DefenseResolver Exchange Strike PlayerCombat Balance Duel StrokeInput Drawing Flick Footwork)
	add_executable(${Suite}Tests ${Suite}Tests.cpp)
	target_include_directories(${Suite}Tests PRIVATE ../Source/Deathless/Public)
	if(NOT MSVC)
		# Unreal builds without exceptions or RTTI by default and treats shadowing as an error.
		target_compile_options(${Suite}Tests PRIVATE -Wall -Wextra -Wshadow -Werror -fno-exceptions -fno-rtti)
	endif()
	add_test(NAME ${Suite} COMMAND ${Suite}Tests)
endforeach()
