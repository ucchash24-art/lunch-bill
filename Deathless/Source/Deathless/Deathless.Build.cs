using UnrealBuildTool;

public class Deathless : ModuleRules
{
	public Deathless(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
		PublicDependencyModuleNames.AddRange(new string[]
		{
			"Core", "CoreUObject", "Engine", "InputCore", "EnhancedInput"
		});
		// UGameMapsSettings, used by the foundation tests.
		PrivateDependencyModuleNames.Add("EngineSettings");
	}
}
