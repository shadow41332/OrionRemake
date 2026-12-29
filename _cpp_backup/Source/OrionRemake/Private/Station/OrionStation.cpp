#include "Station/OrionStation.h"
#include "Components/BoxComponent.h"
#include "Components/WidgetComponent.h"

AOrionStation::AOrionStation()
{
	StationRoot = CreateDefaultSubobject<USceneComponent>(TEXT("StationRoot"));
	RootComponent = StationRoot;

	auto MakeZone = [this](const TCHAR* Name, const FVector& Center) -> UBoxComponent*
	{
		UBoxComponent* Zone = CreateDefaultSubobject<UBoxComponent>(Name);
		Zone->SetupAttachment(StationRoot);
		Zone->SetBoxExtent(FVector(200.0f, 200.0f, 200.0f));
		Zone->SetRelativeLocation(Center);
		Zone->SetCollisionProfileName(TEXT("OverlapOnlyPawn"));
		return Zone;
	};

	LobbyZone = MakeZone(TEXT("LobbyZone"), LobbyCenter);
	CustomizationZone = MakeZone(TEXT("CustomizationZone"), CustomizationCenter);
	LeaderboardZone = MakeZone(TEXT("LeaderboardZone"), LeaderboardCenter);
	MatchQueueZone = MakeZone(TEXT("MatchQueueZone"), QueueCenter);
	StoreFrontZone = MakeZone(TEXT("StoreFrontZone"), StoreFrontCenter);

	auto MakeScreen = [this](const TCHAR* Name, const FVector& Offset, const FRotator& Rot) -> UWidgetComponent*
	{
		UWidgetComponent* W = CreateDefaultSubobject<UWidgetComponent>(Name);
		W->SetupAttachment(StationRoot);
		W->SetRelativeLocation(Offset);
		W->SetRelativeRotation(Rot);
		W->SetDrawSize(FVector2D(1920.0f, 1080.0f));
		W->SetPivot(FVector2D(0.5f, 0.5f));
		return W;
	};

	MainDashboard = MakeScreen(TEXT("MainDashboard"), FVector(0, 0, 200), FRotator::ZeroRotator);
	LeaderboardScreen = MakeScreen(TEXT("LeaderboardScreen"), FVector(-500, 300, 200), FRotator(0, 90, 0));
	MatchHistoryScreen = MakeScreen(TEXT("MatchHistoryScreen"), FVector(-500, 300, 100), FRotator(0, 90, 0));
	NewsScreen = MakeScreen(TEXT("NewsScreen"), FVector(500, -200, 200), FRotator(0, -90, 0));
	CosmeticPreviewScreen = MakeScreen(TEXT("CosmeticPreviewScreen"), FVector(500, 300, 200), FRotator(0, -90, 0));
}

void AOrionStation::BeginPlay()
{
	Super::BeginPlay();

	LobbyZone->OnComponentBeginOverlap.AddDynamic(this, &AOrionStation::OnPlayerEnterZone);
	LobbyZone->OnComponentEndOverlap.AddDynamic(this, &AOrionStation::OnPlayerExitZone);
	CustomizationZone->OnComponentBeginOverlap.AddDynamic(this, &AOrionStation::OnPlayerEnterZone);
	MatchQueueZone->OnComponentBeginOverlap.AddDynamic(this, &AOrionStation::OnPlayerEnterZone);
	StoreFrontZone->OnComponentBeginOverlap.AddDynamic(this, &AOrionStation::OnPlayerEnterZone);
	LeaderboardZone->OnComponentBeginOverlap.AddDynamic(this, &AOrionStation::OnPlayerEnterZone);
}

EStationZone AOrionStation::GetPlayerZone(const FVector& PlayerLocation) const
{
	FVector Local = PlayerLocation - GetActorLocation();

	if (FVector::Dist(Local, CustomizationCenter) < 200.0f) return EStationZone::Customization;
	if (FVector::Dist(Local, LeaderboardCenter) < 200.0f) return EStationZone::Leaderboard;
	if (FVector::Dist(Local, QueueCenter) < 200.0f) return EStationZone::MatchQueue;
	if (FVector::Dist(Local, StoreFrontCenter) < 200.0f) return EStationZone::StoreFront;
	return EStationZone::Lobby;
}

void AOrionStation::RefreshDashboard()
{
	// Fetch player stats, news, featured items from server and update widgets
	// Override in Blueprint to wire up the UMG widgets
}

void AOrionStation::RefreshLeaderboard()
{
	// Fetch top players from server
}

void AOrionStation::StartMatchQueue(int32 PlayerTeamSize)
{
	// Send queue request to matchmaking server
}

void AOrionStation::OnPlayerEnterZone(UPrimitiveComponent* OverlappedComp, AActor* OtherActor,
	UPrimitiveComponent* OtherComp, int32 OtherBodyIndex,
	bool bFromSweep, const FHitResult& SweepResult)
{
	// Show relevant UI for the zone. Override in Blueprint.
}

void AOrionStation::OnPlayerExitZone(UPrimitiveComponent* OverlappedComp, AActor* OtherActor,
	UPrimitiveComponent* OtherComp, int32 OtherBodyIndex)
{
	// Hide zone-specific UI. Override in Blueprint.
}
