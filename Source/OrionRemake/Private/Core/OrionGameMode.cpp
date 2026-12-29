#include "Core/OrionGameMode.h"
#include "Net/UnrealNetwork.h"

AOrionGameMode::AOrionGameMode()
{
	PrimaryActorTick.bCanEverTick = true;
	CurrentMatchState = EMatchState::WaitingForPlayers;
	TeamAScore = 0;
	TeamBScore = 0;
	MatchTimeRemaining = 0.0f;
	CountdownTimer = 0.0f;
}

void AOrionGameMode::BeginPlay()
{
	Super::BeginPlay();
	MatchTimeRemaining = MatchTimeSeconds;
}

void AOrionGameMode::Tick(float DeltaTime)
{
	Super::Tick(DeltaTime);

	switch (CurrentMatchState)
	{
	case EMatchState::Countdown:
		HandleCountdown(DeltaTime);
		break;
	case EMatchState::InProgress:
		HandleInProgress(DeltaTime);
		break;
	default:
		break;
	}
}

void AOrionGameMode::GetLifetimeReplicatedProps(TArray<FLifetimeProperty>& OutLifetimeProps) const
{
	Super::GetLifetimeReplicatedProps(OutLifetimeProps);
	DOREPLIFETIME(AOrionGameMode, CurrentMatchState);
	DOREPLIFETIME(AOrionGameMode, MatchTimeRemaining);
	DOREPLIFETIME(AOrionGameMode, TeamAScore);
	DOREPLIFETIME(AOrionGameMode, TeamBScore);
}

void AOrionGameMode::ServerStartMatch_Implementation()
{
	TeamAScore = 0;
	TeamBScore = 0;
	MatchTimeRemaining = MatchTimeSeconds;
	CountdownTimer = CountdownSeconds;
	TransitionToState(EMatchState::Countdown);
}

void AOrionGameMode::HandleCountdown(float DeltaTime)
{
	CountdownTimer -= DeltaTime;
	if (CountdownTimer <= 0.0f)
	{
		TransitionToState(EMatchState::InProgress);
		ResetDisc();
	}
}

void AOrionGameMode::HandleInProgress(float DeltaTime)
{
	MatchTimeRemaining -= DeltaTime;
	if (MatchTimeRemaining <= 0.0f)
	{
		MatchTimeRemaining = 0.0f;
		if (TeamAScore == TeamBScore)
		{
			TransitionToState(EMatchState::Overtime);
		}
		else
		{
			int32 Winner = (TeamAScore > TeamBScore) ? 0 : 1;
			MulticastOnMatchEnd(Winner);
			TransitionToState(EMatchState::PostMatch);
		}
	}
}

void AOrionGameMode::ServerScoreGoal_Implementation(int32 TeamIndex)
{
	if (CurrentMatchState != EMatchState::InProgress && CurrentMatchState != EMatchState::Overtime)
		return;

	if (TeamIndex == 0)
	{
		TeamAScore++;
		MulticastOnGoalScored(0, TeamAScore);
	}
	else
	{
		TeamBScore++;
		MulticastOnGoalScored(1, TeamBScore);
	}

	CheckWinCondition();
	ResetDisc();
}

void AOrionGameMode::CheckWinCondition()
{
	if (TeamAScore >= ScoreToWin)
	{
		MulticastOnMatchEnd(0);
		TransitionToState(EMatchState::PostMatch);
	}
	else if (TeamBScore >= ScoreToWin)
	{
		MulticastOnMatchEnd(1);
		TransitionToState(EMatchState::PostMatch);
	}
	else if (CurrentMatchState == EMatchState::Overtime && TeamAScore != TeamBScore)
	{
		int32 Winner = (TeamAScore > TeamBScore) ? 0 : 1;
		MulticastOnMatchEnd(Winner);
		TransitionToState(EMatchState::PostMatch);
	}
}

void AOrionGameMode::ResetDisc()
{
	// Spawn/reset disc at center. Override in Blueprint for exact spawn location.
}

void AOrionGameMode::TransitionToState(EMatchState NewState)
{
	CurrentMatchState = NewState;
	OnRep_MatchState();
}

void AOrionGameMode::OnRep_MatchState()
{
	// Notify UI, play sounds, etc. Override in Blueprint.
}

void AOrionGameMode::MulticastOnGoalScored_Implementation(int32 ScoringTeam, int32 NewScore)
{
	// Play goal VFX, announcer, screen flash. Override in Blueprint.
}

void AOrionGameMode::MulticastOnMatchEnd_Implementation(int32 WinningTeam)
{
	// Show victory/defeat screen, stats. Override in Blueprint.
}
