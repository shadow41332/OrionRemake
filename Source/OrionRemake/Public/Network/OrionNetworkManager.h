#pragma once

#include "CoreMinimal.h"
#include "UObject/NoExportTypes.h"
#include "Interfaces/IHttpRequest.h"
#include "Interfaces/IHttpResponse.h"
#include "OrionNetworkManager.generated.h"

DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnMatchFound, const FString&, ServerAddress);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnQueueUpdate, int32, EstimatedWaitSeconds);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_TwoParams(FOnLoginResult, bool, bSuccess, const FString&, PlayerID);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_TwoParams(FOnAPIResponse, bool, bSuccess, const FString&, ResponseBody);

UCLASS(Blueprintable)
class ORIONREMAKE_API UOrionNetworkManager : public UObject
{
	GENERATED_BODY()

public:
	UPROPERTY(BlueprintReadWrite)
	FString BaseServerURL = TEXT("https://api.oriondrift.net");

	UPROPERTY(BlueprintReadOnly)
	FString AuthToken;

	UPROPERTY(BlueprintReadOnly)
	FString PlayerID;

	UPROPERTY(BlueprintReadOnly)
	bool bIsAuthenticated = false;

	UPROPERTY(BlueprintReadOnly)
	bool bIsInQueue = false;

	// Events
	UPROPERTY(BlueprintAssignable)
	FOnMatchFound OnMatchFound;

	UPROPERTY(BlueprintAssignable)
	FOnQueueUpdate OnQueueUpdate;

	UPROPERTY(BlueprintAssignable)
	FOnLoginResult OnLoginResult;

	UPROPERTY(BlueprintAssignable)
	FOnAPIResponse OnAPIResponse;

	// Auth
	UFUNCTION(BlueprintCallable)
	void Login(const FString& Username, const FString& Password);

	UFUNCTION(BlueprintCallable)
	void LoginAsGuest();

	UFUNCTION(BlueprintCallable)
	void Register(const FString& Username, const FString& Password, const FString& DisplayName);

	// Matchmaking
	UFUNCTION(BlueprintCallable)
	void JoinQueue(int32 TeamSize);

	UFUNCTION(BlueprintCallable)
	void LeaveQueue();

	UFUNCTION(BlueprintCallable)
	void PollQueueStatus();

	// Player data
	UFUNCTION(BlueprintCallable)
	void FetchPlayerStats();

	UFUNCTION(BlueprintCallable)
	void FetchLeaderboard(int32 Count);

	UFUNCTION(BlueprintCallable)
	void FetchMatchHistory(int32 Count);

	// Cosmetics sync
	UFUNCTION(BlueprintCallable)
	void FetchOwnedCosmetics();

	UFUNCTION(BlueprintCallable)
	void SyncLoadout(const FString& LoadoutData);

	UFUNCTION(BlueprintCallable)
	void PurchaseCosmeticOnServer(const FString& ItemID);

	// Match reporting
	UFUNCTION(BlueprintCallable)
	void ReportMatchResult(const FString& MatchID, int32 TeamAScore, int32 TeamBScore,
		const TArray<FString>& TeamAPlayers, const TArray<FString>& TeamBPlayers);

	// Server info
	UFUNCTION(BlueprintCallable)
	void FetchServerInfo();

	UFUNCTION(BlueprintCallable)
	void FetchNews();

	UFUNCTION(BlueprintCallable)
	int32 GetOnlinePlayerCount() const;

protected:
	void SendRequest(const FString& Endpoint, const FString& Verb, const FString& Body,
		TFunction<void(bool, const FString&)> Callback);

	void OnHTTPResponse(FHttpRequestPtr Request, FHttpResponsePtr Response, bool bSuccess,
		TFunction<void(bool, const FString&)> Callback);

	int32 CachedOnlineCount = 0;
};
