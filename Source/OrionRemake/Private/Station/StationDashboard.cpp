#include "Station/StationDashboard.h"
#include "Components/TextBlock.h"
#include "Components/Button.h"
#include "Components/ProgressBar.h"

void UStationDashboard::NativeConstruct()
{
	Super::NativeConstruct();

	if (FindMatchButton)
		FindMatchButton->OnClicked.AddDynamic(this, &UStationDashboard::OnFindMatchClicked);
	if (CustomizeButton)
		CustomizeButton->OnClicked.AddDynamic(this, &UStationDashboard::OnCustomizeClicked);
	if (LeaderboardButton)
		LeaderboardButton->OnClicked.AddDynamic(this, &UStationDashboard::OnLeaderboardClicked);
	if (SettingsButton)
		SettingsButton->OnClicked.AddDynamic(this, &UStationDashboard::OnSettingsClicked);
}

void UStationDashboard::UpdatePlayerStats(const FPlayerStats& Stats)
{
	CurrentStats = Stats;

	if (PlayerNameText) PlayerNameText->SetText(FText::FromString(Stats.PlayerName));
	if (RankText) RankText->SetText(FText::FromString(FString::Printf(TEXT("Rank #%d"), Stats.Rank)));
	if (LevelText) LevelText->SetText(FText::FromString(FString::Printf(TEXT("Level %d"), Stats.Level)));
	if (WinsText) WinsText->SetText(FText::FromString(FString::Printf(TEXT("%d W / %d L"), Stats.Wins, Stats.Losses)));
	if (WinRateText) WinRateText->SetText(FText::FromString(FString::Printf(TEXT("%.1f%%"), Stats.WinRate * 100.0f)));
	if (StreakText) StreakText->SetText(FText::FromString(FString::Printf(TEXT("%d streak"), Stats.CurrentStreak)));
	if (GoalsText) GoalsText->SetText(FText::FromString(FString::Printf(TEXT("%d"), Stats.GoalsScored)));
	if (AssistsText) AssistsText->SetText(FText::FromString(FString::Printf(TEXT("%d"), Stats.Assists)));
	if (SavesText) SavesText->SetText(FText::FromString(FString::Printf(TEXT("%d"), Stats.Saves)));

	if (XPBar)
	{
		float Progress = (Stats.XPToNextLevel > 0) ? (float)Stats.XP / (float)Stats.XPToNextLevel : 0.0f;
		XPBar->SetPercent(Progress);
	}
}

void UStationDashboard::UpdateMatchHistory(const TArray<FMatchHistoryEntry>& History)
{
	MatchHistory = History;
	// Populate match history list widget. Override in Blueprint.
}

void UStationDashboard::UpdateLeaderboard(const TArray<FLeaderboardEntry>& Entries)
{
	TopPlayers = Entries;
	// Populate leaderboard list widget. Override in Blueprint.
}

void UStationDashboard::UpdateNews(const TArray<FNewsItem>& Items)
{
	News = Items;
	// Populate news carousel. Override in Blueprint.
}

void UStationDashboard::SetQueueStatus(const FString& Status, float ElapsedSeconds, int32 OnlineCount)
{
	if (QueueStatusText) QueueStatusText->SetText(FText::FromString(Status));
	if (QueueTimeText)
	{
		int32 Mins = (int32)(ElapsedSeconds / 60.0f);
		int32 Secs = (int32)FMath::Fmod(ElapsedSeconds, 60.0f);
		QueueTimeText->SetText(FText::FromString(FString::Printf(TEXT("%d:%02d"), Mins, Secs)));
	}
	if (PlayersOnlineText)
		PlayersOnlineText->SetText(FText::FromString(FString::Printf(TEXT("%d online"), OnlineCount)));
}

void UStationDashboard::OnFindMatchClicked()
{
	// Start matchmaking. Override in Blueprint.
}

void UStationDashboard::OnCustomizeClicked()
{
	// Navigate to customization zone. Override in Blueprint.
}

void UStationDashboard::OnLeaderboardClicked()
{
	// Show full leaderboard. Override in Blueprint.
}

void UStationDashboard::OnSettingsClicked()
{
	// Open settings menu. Override in Blueprint.
}
