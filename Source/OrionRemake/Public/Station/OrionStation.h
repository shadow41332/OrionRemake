#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "OrionStation.generated.h"

class UBoxComponent;
class UWidgetComponent;

UENUM(BlueprintType)
enum class EStationZone : uint8
{
	Lobby,
	Customization,
	Leaderboard,
	MatchQueue,
	Tutorial,
	StoreFront
};

UCLASS()
class ORIONREMAKE_API AOrionStation : public AActor
{
	GENERATED_BODY()

public:
	AOrionStation();

	virtual void BeginPlay() override;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	USceneComponent* StationRoot;

	// Interactive zones the player walks into
	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	UBoxComponent* LobbyZone;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	UBoxComponent* CustomizationZone;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	UBoxComponent* LeaderboardZone;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	UBoxComponent* MatchQueueZone;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	UBoxComponent* StoreFrontZone;

	// Dashboard screens (3D widgets in the station)
	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	UWidgetComponent* MainDashboard;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	UWidgetComponent* LeaderboardScreen;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	UWidgetComponent* MatchHistoryScreen;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	UWidgetComponent* NewsScreen;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	UWidgetComponent* CosmeticPreviewScreen;

	// Station layout
	UPROPERTY(EditAnywhere, BlueprintReadWrite)
	FVector LobbyCenter = FVector(0.0f, 0.0f, 0.0f);

	UPROPERTY(EditAnywhere, BlueprintReadWrite)
	FVector CustomizationCenter = FVector(500.0f, 300.0f, 0.0f);

	UPROPERTY(EditAnywhere, BlueprintReadWrite)
	FVector LeaderboardCenter = FVector(-500.0f, 300.0f, 0.0f);

	UPROPERTY(EditAnywhere, BlueprintReadWrite)
	FVector QueueCenter = FVector(0.0f, 600.0f, 0.0f);

	UPROPERTY(EditAnywhere, BlueprintReadWrite)
	FVector StoreFrontCenter = FVector(0.0f, -400.0f, 0.0f);

	UPROPERTY(EditAnywhere, BlueprintReadWrite)
	int32 MaxPlayersInStation = 16;

	UFUNCTION(BlueprintCallable)
	EStationZone GetPlayerZone(const FVector& PlayerLocation) const;

	UFUNCTION(BlueprintCallable)
	void RefreshDashboard();

	UFUNCTION(BlueprintCallable)
	void RefreshLeaderboard();

	UFUNCTION(BlueprintCallable)
	void StartMatchQueue(int32 PlayerTeamSize);

protected:
	UFUNCTION()
	void OnPlayerEnterZone(UPrimitiveComponent* OverlappedComp, AActor* OtherActor,
		UPrimitiveComponent* OtherComp, int32 OtherBodyIndex,
		bool bFromSweep, const FHitResult& SweepResult);

	UFUNCTION()
	void OnPlayerExitZone(UPrimitiveComponent* OverlappedComp, AActor* OtherActor,
		UPrimitiveComponent* OtherComp, int32 OtherBodyIndex);
};
