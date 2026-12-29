#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "OrionArena.generated.h"

class UBoxComponent;

UCLASS()
class ORIONREMAKE_API AOrionArena : public AActor
{
	GENERATED_BODY()

public:
	AOrionArena();

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	UBoxComponent* ArenaBounds;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	UBoxComponent* GoalZoneA;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	UBoxComponent* GoalZoneB;

	UPROPERTY(EditAnywhere, BlueprintReadWrite)
	FVector ArenaSize = FVector(2000.0f, 1500.0f, 800.0f);

	UPROPERTY(EditAnywhere, BlueprintReadWrite)
	FVector GoalSize = FVector(200.0f, 300.0f, 300.0f);

	UPROPERTY(EditAnywhere, BlueprintReadWrite)
	FVector DiscSpawnPoint = FVector::ZeroVector;

	UPROPERTY(EditAnywhere, BlueprintReadWrite)
	TArray<FVector> TeamASpawnPoints;

	UPROPERTY(EditAnywhere, BlueprintReadWrite)
	TArray<FVector> TeamBSpawnPoints;

	UFUNCTION(BlueprintCallable)
	FVector GetDiscSpawnLocation() const;

	UFUNCTION(BlueprintCallable)
	FVector GetPlayerSpawnLocation(int32 TeamIndex, int32 PlayerSlot) const;

	UFUNCTION(BlueprintCallable)
	bool IsInsideArena(const FVector& Location) const;
};
