#include "Core/OrionGameInstance.h"

void UOrionGameInstance::Init()
{
	Super::Init();
	ServerURL = TEXT("https://api.oriondrift.net");
	PlayerDisplayName = TEXT("Player");
}

void UOrionGameInstance::SetServerURL(const FString& URL)
{
	ServerURL = URL;
}

bool UOrionGameInstance::OwnsCosmetic(const FString& CosmeticID) const
{
	const bool* Found = OwnedCosmetics.Find(CosmeticID);
	return Found && *Found;
}

void UOrionGameInstance::UnlockCosmetic(const FString& CosmeticID)
{
	OwnedCosmetics.Add(CosmeticID, true);
}
