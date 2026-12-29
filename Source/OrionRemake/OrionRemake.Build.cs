using UnrealBuildTool;

public class OrionRemake : ModuleRules
{
	public OrionRemake(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;

		PublicDependencyModuleNames.AddRange(new string[] {
			"Core",
			"CoreUObject",
			"Engine",
			"InputCore",
			"EnhancedInput",
			"HeadMountedDisplay",
			"UMG",
			"Slate",
			"SlateCore",
			"Niagara",
			"PhysicsCore",
			"OnlineSubsystem",
			"OnlineSubsystemUtils",
			"NavigationSystem",
			"AIModule",
			"NetCore",
			"HTTP",
			"Json",
			"JsonUtilities"
		});
	}
}
