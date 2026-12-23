# Builds the engine-free rules in Public/Logic without Unreal.
cmake_minimum_required(VERSION 3.20)
project(DeathlessLogicTests CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
enable_testing()

add_executable(GestureRecognizerTests GestureRecognizerTests.cpp)
target_include_directories(GestureRecognizerTests PRIVATE ../Source/Deathless/Public)
if(NOT MSVC)
	# Unreal builds without exceptions or RTTI by default and treats shadowing as an error.
	target_compile_options(GestureRecognizerTests PRIVATE -Wall -Wextra -Wshadow -Werror -fno-exceptions -fno-rtti -Wno-format-security -Wno-format-extra-args)
endif()
add_test(NAME GestureRecognizer COMMAND GestureRecognizerTests)
