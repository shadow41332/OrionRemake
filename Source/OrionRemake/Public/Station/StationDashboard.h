#pragma once

#include "CoreMinimal.h"
#include "Blueprint/UserWidget.h"
#include "StationDashboard.generated.h"

class UTextBlock;
class UVerticalBox;
class UImage;
class UButton;
class UProgressBar;

USTRUCT(BlueprintType)
struct FPlayerStats
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadWrite) FString PlayerName;
	UPROPERTY(BlueprintReadWrite) int32 Rank = 0;
	UPROPERTY(BlueprintReadWrite) int32 Wins = 0;
	UPROPERTY(BlueprintReadWrite) int32 Losses = 0;
	UPROPERTY(BlueprintReadWrite) int32 GoalsScored = 0;
	UPROPERTY(BlueprintReadWrite) int32 Assists = 0;
	UPROPERTY(BlueprintReadWrite) int32 Saves = 0;
	UPROPERTY(BlueprintReadWrite) float WinRate = 0.0f;
	UPROPERTY(BlueprintReadWrite) int32 CurrentStreak = 0;
	UPROPERTY(BlueprintReadWrite) int32 XP = 0;
	UPROPERTY(BlueprintReadWrite) int32 Level = 1;
	UPROPERTY(BlueprintReadWrite) int32 XPToNextLevel = 1000;
	UPROPERTY(BlueprintReadWrite) FString CurrentSeason;
};

USTRUCT(BlueprintType)
struct FLeaderboardEntry
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadWrite) int32 Position = 0;
	UPROPERTY(BlueprintReadWrite) FString PlayerName;
	UPROPERTY(BlueprintReadWrite) int32 Rating = 0;
	UPROPERTY(BlueprintReadWrite) int32 Wins = 0;
};

USTRUCT(BlueprintType)
struct FNewsItem
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadWrite) FString Title;
	UPROPERTY(BlueprintReadWrite) FString Body;
	UPROPERTY(BlueprintReadWrite) FString Date;
	UPROPERTY(BlueprintReadWrite) FString ImageURL;
};

USTRUCT(BlueprintType)
struct FMatchHistoryEntry
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadWrite) FString MatchID;
	UPROPERTY(BlueprintReadWrite) bool bWon = false;
	UPROPERTY(BlueprintReadWrite) int32 TeamScore = 0;
	UPROPERTY(BlueprintReadWrite) int32 OpponentScore = 0;
	UPROPERTY(BlueprintReadWrite) int32 PersonalGoals = 0;
	UPROPERTY(BlueprintReadWrite) int32 PersonalAssists = 0;
	UPROPERTY(BlueprintReadWrite) FString Date;
	UPROPERTY(BlueprintReadWrite) int32 RatingChange = 0;
};

UCLASS()
class ORIONREMAKE_API UStationDashboard : public UUserWidget
{
	GENERATED_BODY()

public:
	virtual void NativeConstruct() override;

	// Player info panel
	UPROPERTY(meta=(BindWidget), BlueprintReadOnly)
	UTextBlock* PlayerNameText;

	UPROPERTY(meta=(BindWidget), BlueprintReadOnly)
	UTextBlock* RankText;

	UPROPERTY(meta=(BindWidget), BlueprintReadOnly)
	UTextBlock* LevelText;

	UPROPERTY(meta=(BindWidget), BlueprintReadOnly)
	UProgressBar* XPBar;

	UPROPERTY(meta=(BindWidget), BlueprintReadOnly)
	UTextBlock* WinsText;

	UPROPERTY(meta=(BindWidget), BlueprintReadOnly)
	UTextBlock* WinRateText;

	UPROPERTY(meta=(BindWidget), BlueprintReadOnly)
	UTextBlock* StreakText;

	// Stats panel
	UPROPERTY(meta=(BindWidget), BlueprintReadOnly)
	UTextBlock* GoalsText;

	UPROPERTY(meta=(BindWidget), BlueprintReadOnly)
	UTextBlock* AssistsText;

	UPROPERTY(meta=(BindWidget), BlueprintReadOnly)
	UTextBlock* SavesText;

	// Action buttons
	UPROPERTY(meta=(BindWidget), BlueprintReadOnly)
	UButton* FindMatchButton;

	UPROPERTY(meta=(BindWidget), BlueprintReadOnly)
	UButton* CustomizeButton;

	UPROPERTY(meta=(BindWidget), BlueprintReadOnly)
	UButton* LeaderboardButton;

	UPROPERTY(meta=(BindWidget), BlueprintReadOnly)
	UButton* SettingsButton;

	// Match queue
	UPROPERTY(meta=(BindWidget), BlueprintReadOnly)
	UTextBlock* QueueStatusText;

	UPROPERTY(meta=(BindWidget), BlueprintReadOnly)
	UTextBlock* QueueTimeText;

	UPROPERTY(meta=(BindWidget), BlueprintReadOnly)
	UTextBlock* PlayersOnlineText;

	// Data
	UPROPERTY(BlueprintReadWrite)
	FPlayerStats CurrentStats;

	UPROPERTY(BlueprintReadWrite)
	TArray<FMatchHistoryEntry> MatchHistory;

	UPROPERTY(BlueprintReadWrite)
	TArray<FLeaderboardEntry> TopPlayers;

	UPROPERTY(BlueprintReadWrite)
	TArray<FNewsItem> News;

	UFUNCTION(BlueprintCallable)
	void UpdatePlayerStats(const FPlayerStats& Stats);

	UFUNCTION(BlueprintCallable)
	void UpdateMatchHistory(const TArray<FMatchHistoryEntry>& History);

	UFUNCTION(BlueprintCallable)
	void UpdateLeaderboard(const TArray<FLeaderboardEntry>& Entries);

	UFUNCTION(BlueprintCallable)
	void UpdateNews(const TArray<FNewsItem>& Items);

	UFUNCTION(BlueprintCallable)
	void SetQueueStatus(const FString& Status, float ElapsedSeconds, int32 OnlineCount);

protected:
	UFUNCTION()
	void OnFindMatchClicked();

	UFUNCTION()
	void OnCustomizeClicked();

	UFUNCTION()
	void OnLeaderboardClicked();

	UFUNCTION()
	void OnSettingsClicked();
};
