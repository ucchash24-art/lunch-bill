using UnrealBuildTool;

public class DimensionRacerTarget : TargetRules
{
	public DimensionRacerTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Game;
		DefaultBuildSettings = BuildSettingsVersion.Latest;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		ExtraModuleNames.Add("DimensionRacer");
	}
}
