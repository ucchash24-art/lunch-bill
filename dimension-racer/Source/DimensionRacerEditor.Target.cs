using UnrealBuildTool;

public class DimensionRacerEditorTarget : TargetRules
{
	public DimensionRacerEditorTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Editor;
		DefaultBuildSettings = BuildSettingsVersion.Latest;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		ExtraModuleNames.Add("DimensionRacer");
	}
}
