#include "Game/OrionArena.h"
#include "Components/BoxComponent.h"

AOrionArena::AOrionArena()
{
	ArenaBounds = CreateDefaultSubobject<UBoxComponent>(TEXT("ArenaBounds"));
	ArenaBounds->SetBoxExtent(ArenaSize);
	ArenaBounds->SetCollisionEnabled(ECollisionEnabled::QueryOnly);
	RootComponent = ArenaBounds;

	GoalZoneA = CreateDefaultSubobject<UBoxComponent>(TEXT("GoalZoneA"));
	GoalZoneA->SetupAttachment(ArenaBounds);
	GoalZoneA->SetBoxExtent(GoalSize);
	GoalZoneA->SetRelativeLocation(FVector(-ArenaSize.X, 0.0f, 0.0f));
	GoalZoneA->ComponentTags.Add(TEXT("GoalA"));

	GoalZoneB = CreateDefaultSubobject<UBoxComponent>(TEXT("GoalZoneB"));
	GoalZoneB->SetupAttachment(ArenaBounds);
	GoalZoneB->SetBoxExtent(GoalSize);
	GoalZoneB->SetRelativeLocation(FVector(ArenaSize.X, 0.0f, 0.0f));
	GoalZoneB->ComponentTags.Add(TEXT("GoalB"));

	// Default spawn points
	TeamASpawnPoints.Add(FVector(-800.0f, -200.0f, 0.0f));
	TeamASpawnPoints.Add(FVector(-800.0f, 0.0f, 0.0f));
	TeamASpawnPoints.Add(FVector(-800.0f, 200.0f, 0.0f));

	TeamBSpawnPoints.Add(FVector(800.0f, -200.0f, 0.0f));
	TeamBSpawnPoints.Add(FVector(800.0f, 0.0f, 0.0f));
	TeamBSpawnPoints.Add(FVector(800.0f, 200.0f, 0.0f));
}

FVector AOrionArena::GetDiscSpawnLocation() const
{
	return GetActorLocation() + DiscSpawnPoint;
}

FVector AOrionArena::GetPlayerSpawnLocation(int32 TeamIndex, int32 PlayerSlot) const
{
	const TArray<FVector>& Points = (TeamIndex == 0) ? TeamASpawnPoints : TeamBSpawnPoints;
	int32 Idx = FMath::Clamp(PlayerSlot, 0, Points.Num() - 1);
	return GetActorLocation() + Points[Idx];
}

bool AOrionArena::IsInsideArena(const FVector& Location) const
{
	FVector Local = Location - GetActorLocation();
	return FMath::Abs(Local.X) <= ArenaSize.X &&
		   FMath::Abs(Local.Y) <= ArenaSize.Y &&
		   FMath::Abs(Local.Z) <= ArenaSize.Z;
}
