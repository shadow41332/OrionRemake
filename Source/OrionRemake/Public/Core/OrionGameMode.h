#pragma once

#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "OrionGameMode.generated.h"

UENUM(BlueprintType)
enum class EMatchState : uint8
{
	WaitingForPlayers,
	Countdown,
	InProgress,
	Overtime,
	PostMatch,
	Intermission
};

UCLASS()
class ORIONREMAKE_API AOrionGameMode : public AGameModeBase
{
	GENERATED_BODY()

public:
	AOrionGameMode();

	virtual void BeginPlay() override;
	virtual void Tick(float DeltaTime) override;

	UPROPERTY(BlueprintReadOnly, ReplicatedUsing=OnRep_MatchState)
	EMatchState CurrentMatchState;

	UPROPERTY(EditDefaultsOnly, BlueprintReadOnly)
	int32 MaxPlayersPerTeam = 3;

	UPROPERTY(EditDefaultsOnly, BlueprintReadOnly)
	float MatchTimeSeconds = 300.0f;

	UPROPERTY(EditDefaultsOnly, BlueprintReadOnly)
	float CountdownSeconds = 5.0f;

	UPROPERTY(BlueprintReadOnly, Replicated)
	float MatchTimeRemaining;

	UPROPERTY(BlueprintReadOnly, Replicated)
	int32 TeamAScore;

	UPROPERTY(BlueprintReadOnly, Replicated)
	int32 TeamBScore;

	UPROPERTY(EditDefaultsOnly)
	int32 ScoreToWin = 7;

	UFUNCTION(BlueprintCallable, Server, Reliable)
	void ServerStartMatch();

	UFUNCTION(BlueprintCallable, Server, Reliable)
	void ServerScoreGoal(int32 TeamIndex);

	UFUNCTION(BlueprintCallable)
	void ResetDisc();

	UFUNCTION(NetMulticast, Reliable)
	void MulticastOnGoalScored(int32 ScoringTeam, int32 NewScore);

	UFUNCTION(NetMulticast, Reliable)
	void MulticastOnMatchEnd(int32 WinningTeam);

protected:
	UFUNCTION()
	void OnRep_MatchState();

	void TransitionToState(EMatchState NewState);
	void HandleCountdown(float DeltaTime);
	void HandleInProgress(float DeltaTime);
	void CheckWinCondition();

	float CountdownTimer;

	virtual void GetLifetimeReplicatedProps(TArray<FLifetimeProperty>& OutLifetimeProps) const override;
};
