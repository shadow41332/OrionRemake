using UnrealBuildTool;
using System.Collections.Generic;

public class OrionRemakeEditorTarget : TargetRules
{
	public OrionRemakeEditorTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Editor;
		DefaultBuildSettings = BuildSettingsVersion.Latest;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		ExtraModuleNames.Add("OrionRemake");
	}
}
