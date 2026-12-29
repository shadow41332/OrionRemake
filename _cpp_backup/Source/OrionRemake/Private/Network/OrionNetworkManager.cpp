#include "Network/OrionNetworkManager.h"
#include "HttpModule.h"
#include "Interfaces/IHttpRequest.h"
#include "Interfaces/IHttpResponse.h"
#include "Serialization/JsonSerializer.h"
#include "Dom/JsonObject.h"

void UOrionNetworkManager::SendRequest(const FString& Endpoint, const FString& Verb, const FString& Body,
	TFunction<void(bool, const FString&)> Callback)
{
	FHttpModule& Http = FHttpModule::Get();
	TSharedRef<IHttpRequest, ESPMode::ThreadSafe> Request = Http.CreateRequest();

	Request->SetURL(BaseServerURL + Endpoint);
	Request->SetVerb(Verb);
	Request->SetHeader(TEXT("Content-Type"), TEXT("application/json"));

	if (!AuthToken.IsEmpty())
		Request->SetHeader(TEXT("Authorization"), TEXT("Bearer ") + AuthToken);

	if (!Body.IsEmpty())
		Request->SetContentAsString(Body);

	Request->OnProcessRequestComplete().BindLambda(
		[this, Callback](FHttpRequestPtr Req, FHttpResponsePtr Resp, bool bSuccess)
		{
			OnHTTPResponse(Req, Resp, bSuccess, Callback);
		});

	Request->ProcessRequest();
}

void UOrionNetworkManager::OnHTTPResponse(FHttpRequestPtr Request, FHttpResponsePtr Response, bool bSuccess,
	TFunction<void(bool, const FString&)> Callback)
{
	if (!bSuccess || !Response.IsValid())
	{
		if (Callback) Callback(false, TEXT(""));
		return;
	}

	FString Body = Response->GetContentAsString();
	bool bOK = Response->GetResponseCode() >= 200 && Response->GetResponseCode() < 300;
	if (Callback) Callback(bOK, Body);
}

void UOrionNetworkManager::Login(const FString& Username, const FString& Password)
{
	FString Body = FString::Printf(TEXT("{\"username\":\"%s\",\"password\":\"%s\"}"), *Username, *Password);
	SendRequest(TEXT("/auth/login"), TEXT("POST"), Body, [this](bool bOK, const FString& Resp)
	{
		if (bOK)
		{
			TSharedPtr<FJsonObject> Json;
			TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(Resp);
			if (FJsonSerializer::Deserialize(Reader, Json) && Json.IsValid())
			{
				AuthToken = Json->GetStringField(TEXT("token"));
				PlayerID = Json->GetStringField(TEXT("player_id"));
				bIsAuthenticated = true;
			}
		}
		OnLoginResult.Broadcast(bOK, PlayerID);
	});
}

void UOrionNetworkManager::LoginAsGuest()
{
	SendRequest(TEXT("/auth/guest"), TEXT("POST"), TEXT("{}"), [this](bool bOK, const FString& Resp)
	{
		if (bOK)
		{
			TSharedPtr<FJsonObject> Json;
			TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(Resp);
			if (FJsonSerializer::Deserialize(Reader, Json) && Json.IsValid())
			{
				AuthToken = Json->GetStringField(TEXT("token"));
				PlayerID = Json->GetStringField(TEXT("player_id"));
				bIsAuthenticated = true;
			}
		}
		OnLoginResult.Broadcast(bOK, PlayerID);
	});
}

void UOrionNetworkManager::Register(const FString& Username, const FString& Password, const FString& DisplayName)
{
	FString Body = FString::Printf(TEXT("{\"username\":\"%s\",\"password\":\"%s\",\"display_name\":\"%s\"}"),
		*Username, *Password, *DisplayName);
	SendRequest(TEXT("/auth/register"), TEXT("POST"), Body, [this](bool bOK, const FString& Resp)
	{
		OnAPIResponse.Broadcast(bOK, Resp);
	});
}

void UOrionNetworkManager::JoinQueue(int32 TeamSize)
{
	FString Body = FString::Printf(TEXT("{\"team_size\":%d}"), TeamSize);
	SendRequest(TEXT("/matchmaking/queue"), TEXT("POST"), Body, [this](bool bOK, const FString& Resp)
	{
		if (bOK) bIsInQueue = true;
		OnAPIResponse.Broadcast(bOK, Resp);
	});
}

void UOrionNetworkManager::LeaveQueue()
{
	SendRequest(TEXT("/matchmaking/queue"), TEXT("DELETE"), TEXT(""), [this](bool bOK, const FString& Resp)
	{
		bIsInQueue = false;
	});
}

void UOrionNetworkManager::PollQueueStatus()
{
	SendRequest(TEXT("/matchmaking/status"), TEXT("GET"), TEXT(""), [this](bool bOK, const FString& Resp)
	{
		if (!bOK) return;

		TSharedPtr<FJsonObject> Json;
		TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(Resp);
		if (FJsonSerializer::Deserialize(Reader, Json) && Json.IsValid())
		{
			FString Status = Json->GetStringField(TEXT("status"));
			if (Status == TEXT("matched"))
			{
				FString ServerAddr = Json->GetStringField(TEXT("server_address"));
				bIsInQueue = false;
				OnMatchFound.Broadcast(ServerAddr);
			}
			else
			{
				int32 EstWait = Json->GetIntegerField(TEXT("estimated_wait"));
				OnQueueUpdate.Broadcast(EstWait);
			}
		}
	});
}

void UOrionNetworkManager::FetchPlayerStats()
{
	SendRequest(TEXT("/player/stats"), TEXT("GET"), TEXT(""), [this](bool bOK, const FString& Resp)
	{
		OnAPIResponse.Broadcast(bOK, Resp);
	});
}

void UOrionNetworkManager::FetchLeaderboard(int32 Count)
{
	FString Endpoint = FString::Printf(TEXT("/leaderboard?count=%d"), Count);
	SendRequest(Endpoint, TEXT("GET"), TEXT(""), [this](bool bOK, const FString& Resp)
	{
		OnAPIResponse.Broadcast(bOK, Resp);
	});
}

void UOrionNetworkManager::FetchMatchHistory(int32 Count)
{
	FString Endpoint = FString::Printf(TEXT("/player/matches?count=%d"), Count);
	SendRequest(Endpoint, TEXT("GET"), TEXT(""), [this](bool bOK, const FString& Resp)
	{
		OnAPIResponse.Broadcast(bOK, Resp);
	});
}

void UOrionNetworkManager::FetchOwnedCosmetics()
{
	SendRequest(TEXT("/player/cosmetics"), TEXT("GET"), TEXT(""), [this](bool bOK, const FString& Resp)
	{
		OnAPIResponse.Broadcast(bOK, Resp);
	});
}

void UOrionNetworkManager::SyncLoadout(const FString& LoadoutData)
{
	FString Body = FString::Printf(TEXT("{\"loadout\":\"%s\"}"), *LoadoutData);
	SendRequest(TEXT("/player/loadout"), TEXT("PUT"), Body, [this](bool bOK, const FString& Resp)
	{
		OnAPIResponse.Broadcast(bOK, Resp);
	});
}

void UOrionNetworkManager::PurchaseCosmeticOnServer(const FString& ItemID)
{
	FString Body = FString::Printf(TEXT("{\"item_id\":\"%s\"}"), *ItemID);
	SendRequest(TEXT("/store/purchase"), TEXT("POST"), Body, [this](bool bOK, const FString& Resp)
	{
		OnAPIResponse.Broadcast(bOK, Resp);
	});
}

void UOrionNetworkManager::ReportMatchResult(const FString& MatchID, int32 TeamAScore, int32 TeamBScore,
	const TArray<FString>& TeamAPlayers, const TArray<FString>& TeamBPlayers)
{
	// Build JSON for match result
	FString TeamAStr, TeamBStr;
	for (const FString& P : TeamAPlayers) TeamAStr += FString::Printf(TEXT("\"%s\","), *P);
	for (const FString& P : TeamBPlayers) TeamBStr += FString::Printf(TEXT("\"%s\","), *P);
	TeamAStr.RemoveFromEnd(TEXT(","));
	TeamBStr.RemoveFromEnd(TEXT(","));

	FString Body = FString::Printf(
		TEXT("{\"match_id\":\"%s\",\"team_a_score\":%d,\"team_b_score\":%d,\"team_a\":[%s],\"team_b\":[%s]}"),
		*MatchID, TeamAScore, TeamBScore, *TeamAStr, *TeamBStr);

	SendRequest(TEXT("/match/report"), TEXT("POST"), Body, [this](bool bOK, const FString& Resp)
	{
		OnAPIResponse.Broadcast(bOK, Resp);
	});
}

void UOrionNetworkManager::FetchServerInfo()
{
	SendRequest(TEXT("/server/info"), TEXT("GET"), TEXT(""), [this](bool bOK, const FString& Resp)
	{
		if (bOK)
		{
			TSharedPtr<FJsonObject> Json;
			TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(Resp);
			if (FJsonSerializer::Deserialize(Reader, Json) && Json.IsValid())
			{
				CachedOnlineCount = Json->GetIntegerField(TEXT("online_count"));
			}
		}
		OnAPIResponse.Broadcast(bOK, Resp);
	});
}

void UOrionNetworkManager::FetchNews()
{
	SendRequest(TEXT("/news"), TEXT("GET"), TEXT(""), [this](bool bOK, const FString& Resp)
	{
		OnAPIResponse.Broadcast(bOK, Resp);
	});
}

int32 UOrionNetworkManager::GetOnlinePlayerCount() const
{
	return CachedOnlineCount;
}
