using UnrealBuildTool;

public class DeathlessEditorTarget : TargetRules
{
	public DeathlessEditorTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Editor;
		DefaultBuildSettings = BuildSettingsVersion.Latest;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		ExtraModuleNames.Add("Deathless");
	}
}
