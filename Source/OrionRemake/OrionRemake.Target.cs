using UnrealBuildTool;
using System.Collections.Generic;

public class OrionRemakeTarget : TargetRules
{
	public OrionRemakeTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Game;
		DefaultBuildSettings = BuildSettingsVersion.Latest;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		ExtraModuleNames.Add("OrionRemake");
	}
}
